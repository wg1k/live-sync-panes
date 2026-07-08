#!/usr/bin/env node
// Action entrypoint: toggles one of this plugin's panes open/closed.
//
// Keybindings in Herdr can only target actions (type = "plugin_action"), not
// pane entrypoints directly. This action is the bridge: it asks Herdr to
// open the overlay, which then runs broadcast.ts or live.ts interactively.
// Which pane to open is picked by the manifest, which passes it as argv[2]
// (defaults to "prompt", the one-shot broadcast overlay).
//
// Without this toggle, pressing the keybinding again while the pane is
// already open (e.g. prefix+y twice) stacks a second, independent instance
// -- for live-sync that means two overlays both relaying keystrokes into
// the same targets at once. So: if this entrypoint's pane is already open
// in the current tab, close it instead of opening a duplicate.
//
// The two entrypoints are also mutually exclusive: broadcast and live-sync
// open onto the same targets and typing into the wrong one is exactly the
// kind of mistake this plugin should make impossible, not just unlikely.
// Opening either one closes the other first if it's open.

import { spawnSync } from "node:child_process";
import { HERDR_BIN, listPanes, resolveTargetTabId, resolveTargets, runHerdr, SELF_PANE_ID } from "./lib.ts";

type Entrypoint = "prompt" | "live";

// Must match each pane's `title` in herdr-plugin.toml -- that title is what
// Herdr reports back as a pane's `label`, the only way to recognize "this
// pane is already an instance of this entrypoint" from the outside.
const PANE_TITLE: Record<Entrypoint, string> = {
  prompt: "Broadcast command to panes",
  live: "Live-sync keystrokes to panes",
};

function isEntrypoint(value: string): value is Entrypoint {
  return value === "prompt" || value === "live";
}

const requested = process.argv[2] ?? "prompt";
if (!isEntrypoint(requested)) {
  console.error(`live-sync-panes: unknown entrypoint "${requested}" (expected "prompt" or "live")`);
  process.exit(1);
}

let panes;
try {
  panes = listPanes();
} catch (e) {
  console.error(`live-sync-panes: ${(e as Error).message}`);
  process.exit(1);
}

const tabId = resolveTargetTabId(panes, { tabIdHint: process.env.HERDR_TAB_ID, selfPaneId: SELF_PANE_ID });
const tabPanes = tabId ? resolveTargets(panes, tabId) : [];

function closePane(paneId: string): void {
  const res = runHerdr(["pane", "close", paneId]);
  if (res.error || res.status !== 0) {
    console.error(`live-sync-panes: failed to close existing pane: ${res.error?.message ?? res.stderr.trim()}`);
    process.exit(1);
  }
}

const existingSame = tabPanes.find((p) => p.label === PANE_TITLE[requested]);
if (existingSame) {
  closePane(existingSame.pane_id);
  process.exit(0);
}

const other: Entrypoint = requested === "live" ? "prompt" : "live";
const existingOther = tabPanes.find((p) => p.label === PANE_TITLE[other]);
if (existingOther) {
  closePane(existingOther.pane_id);
}

const res = spawnSync(
  HERDR_BIN,
  [
    "plugin",
    "pane",
    "open",
    "--plugin",
    "live-sync-panes",
    "--entrypoint",
    requested,
    // "overlay" (the manifest default) zooms and hides every sibling pane --
    // useless for a plugin whose whole point is acting on those siblings.
    // "split" opens alongside them instead, so you can see what you're
    // broadcasting/syncing to while you do it.
    "--placement",
    "split",
    "--direction",
    "right",
  ],
  { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
);

if (res.error) {
  console.error(`live-sync-panes: failed to open overlay: ${res.error.message}`);
  process.exit(1);
}
if (res.status !== 0) {
  process.stderr.write(res.stderr || "");
  process.exit(res.status ?? 1);
}

// live-sync doesn't echo anything (see live.ts) -- the target panes are the
// whole point, this one just needs to exist to capture keystrokes. Shrink
// it out of the way by growing the invoking pane into its space. Herdr
// itself enforces a minimum pane width no matter how large --amount is
// (verified empirically: requesting 0.45 up to 0.8 all land on the same
// floor), so this can't collapse the pane to nothing or misbehave on a
// narrower screen -- it just claims back as much space as Herdr allows.
// Not done for "prompt": that one needs to stay readable to type a command.
if (requested === "live" && SELF_PANE_ID) {
  runHerdr(["pane", "resize", "--pane", SELF_PANE_ID, "--direction", "right", "--amount", "0.49"]);
}

process.exit(0);
