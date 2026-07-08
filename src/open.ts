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
const existing = tabId
  ? resolveTargets(panes, tabId).find((p) => p.label === PANE_TITLE[requested])
  : undefined;

if (existing) {
  const res = runHerdr(["pane", "close", existing.pane_id]);
  if (res.error || res.status !== 0) {
    console.error(`live-sync-panes: failed to close existing pane: ${res.error?.message ?? res.stderr.trim()}`);
    process.exit(1);
  }
  process.exit(0);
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
process.exit(0);
