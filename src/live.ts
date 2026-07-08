#!/usr/bin/env node
// Live keystroke sync: everything typed into this overlay is relayed to
// every sibling pane in the tab as it's typed, tmux `synchronize-panes`
// style — including Enter, Ctrl-C, arrow keys, etc.
//
// Herdr's plugin API has no key-input hook on existing panes (there is no
// way to intercept keystrokes typed into a pane that already exists), so
// this works the other way round: it's a dedicated pane you type INTO
// instead, and it fans every keystroke out live via `herdr pane send-text`.

import {
  clearPaneStatus,
  formatPaneLabel,
  listPanes,
  resolveTargetTabId,
  resolveTargets,
  runHerdr,
  setPaneStatus,
  SELF_PANE_ID,
  type Pane,
} from "./lib.ts";

const SYNC_STATUS = "⇄ live-sync";

// Ctrl-] (0x1d) ends the session. Chosen because it's not used by shells or
// editors in normal operation (historically the telnet escape character).
const END_BYTE = 0x1d;

function relayChunk(chunk: Buffer, targets: Pane[]): void {
  const text = chunk.toString("utf8");
  // Local echo: this overlay has no shell of its own, so raw mode would
  // otherwise show nothing as you type.
  process.stdout.write(text);
  for (const p of targets) {
    const res = runHerdr(["pane", "send-text", p.pane_id, text]);
    if (res.error || res.status !== 0) {
      const reason = res.error ? res.error.message : res.stderr.trim();
      process.stdout.write(`\n[sync: failed to reach ${p.pane_id}: ${reason}]\n`);
    }
  }
}

async function main(): Promise<void> {
  let panes;
  try {
    panes = listPanes();
  } catch (e) {
    console.error(`live-sync-panes: ${(e as Error).message}`);
    process.exitCode = 1;
    return;
  }

  const tabId = resolveTargetTabId(panes, {
    tabIdHint: process.env.HERDR_TAB_ID,
    selfPaneId: SELF_PANE_ID,
  });
  if (!tabId) {
    console.error("live-sync-panes: could not determine the current tab. Aborting.");
    process.exitCode = 1;
    return;
  }

  const targets = resolveTargets(panes, tabId, SELF_PANE_ID);
  if (targets.length === 0) {
    console.log("live-sync-panes: no other panes in this tab to sync with.");
    console.log("Split the tab into multiple panes first, then try again.");
    return;
  }

  if (!process.stdin.isTTY) {
    console.error("live-sync-panes: live sync requires a TTY.");
    process.exitCode = 1;
    return;
  }

  console.log(`LIVE SYNC — typing here mirrors to ${targets.length} pane(s) in tab ${tabId}:`);
  for (const p of targets) console.log(formatPaneLabel(p));
  console.log("\nPress Ctrl-] to stop syncing and close.\n");

  // Badge target panes in Herdr's own UI for the duration of the session,
  // instead of only listing them as plain text in this overlay. Best-effort:
  // a badge that fails to set/clear doesn't block syncing.
  for (const p of targets) setPaneStatus(p.pane_id, SYNC_STATUS);
  const clearBadges = () => {
    for (const p of targets) clearPaneStatus(p.pane_id);
  };
  process.on("exit", clearBadges);

  process.stdin.setRawMode(true);
  process.stdin.resume();

  try {
    await new Promise<void>((resolve) => {
      process.stdin.on("data", (chunk: Buffer) => {
        if (chunk.includes(END_BYTE)) {
          resolve();
          return;
        }
        relayChunk(chunk, targets);
      });
    });
  } finally {
    process.stdin.setRawMode(false);
    process.stdin.pause();
    clearBadges();
    process.off("exit", clearBadges);
  }

  console.log("\n\nlive-sync-panes: sync stopped.");
}

main().catch((e: unknown) => {
  console.error(`live-sync-panes: unexpected error: ${e instanceof Error ? e.stack : e}`);
  process.exitCode = 1;
});
