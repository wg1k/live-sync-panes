#!/usr/bin/env node
// Live keystroke sync: everything typed into this overlay is relayed to
// every sibling pane in the tab as it's typed, tmux `synchronize-panes`
// style — including Enter, Ctrl-C, arrow keys, etc.
//
// Herdr's plugin API has no key-input hook on existing panes (there is no
// way to intercept keystrokes typed into a pane that already exists), so
// this works the other way round: it's a dedicated pane you type INTO
// instead, and it fans every keystroke out live via `herdr pane send-text`.

import { listPanes, resolveTargetTabId, resolveTargets, runHerdr, SELF_PANE_ID, type Pane } from "./lib.ts";

// Ctrl-] (0x1d) ends the session. Chosen because it's not used by shells or
// editors in normal operation (historically the telnet escape character).
const END_BYTE = 0x1d;

function relayChunk(chunk: Buffer, targets: Pane[]): void {
  // No local echo: what you type shows up on the target panes themselves,
  // which is the whole point of watching them. Echoing it here too, in a
  // pane with no real shell/line-editor of its own, only fought raw mode
  // (backspace didn't erase, Enter returned to column 1 over old text).
  const text = chunk.toString("utf8");
  for (const p of targets) {
    const res = runHerdr(["pane", "send-text", p.pane_id, text]);
    if (res.error || res.status !== 0) {
      const reason = res.error ? res.error.message : res.stderr.trim();
      process.stdout.write(`[sync: failed to reach ${p.pane_id}: ${reason}]\r\n`);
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

  // With placement=split, target panes sit right next to this one, so
  // there's no need to also print each one as text here.
  console.log(`LIVE SYNC — typing here mirrors to ${targets.length} pane(s) in tab ${tabId}.`);
  console.log("Press Ctrl-] to stop syncing and close.\n");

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
  }

  console.log("\n\nlive-sync-panes: sync stopped.");
}

main().catch((e: unknown) => {
  console.error(`live-sync-panes: unexpected error: ${e instanceof Error ? e.stack : e}`);
  process.exitCode = 1;
});
