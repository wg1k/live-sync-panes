#!/usr/bin/env node
// Action entrypoint: opens one of this plugin's overlay panes.
//
// Keybindings in Herdr can only target actions (type = "plugin_action"), not
// pane entrypoints directly. This action is the bridge: it asks Herdr to
// open the overlay, which then runs broadcast.ts or live.ts interactively.
//
// An "overlay" plugin pane targets the currently active pane's tab, so no
// target needs to be passed here. Which pane to open is picked by the
// manifest, which passes it as argv[2] (defaults to "prompt", the one-shot
// broadcast overlay).

import { spawnSync } from "node:child_process";
import { HERDR_BIN } from "./lib.ts";

type Entrypoint = "prompt" | "live";

function isEntrypoint(value: string): value is Entrypoint {
  return value === "prompt" || value === "live";
}

const requested = process.argv[2] ?? "prompt";
if (!isEntrypoint(requested)) {
  console.error(`live-sync-panes: unknown entrypoint "${requested}" (expected "prompt" or "live")`);
  process.exit(1);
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
