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
  listPanes,
  resolveTargetTabId,
  resolveTargets,
  runHerdr,
  setPaneStatus,
  SELF_PANE_ID,
  type Pane,
} from "./lib.ts";

const SYNC_STATUS = "⇄ live-sync";

// Herdr can force-close this pane directly (e.g. prefix+x), which kills the
// process with SIGKILL -- not interceptable by any process, in any
// language, so nothing here can *guarantee* a clean badge clear. Instead of
// a persistent badge, refresh a short-TTL one on a heartbeat: a live
// session keeps renewing it well before it expires, but a killed one heals
// itself within one heartbeat interval instead of lingering forever.
const BADGE_TTL_MS = 12_000;
const BADGE_HEARTBEAT_MS = 5_000;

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

  // With placement=split, target panes sit right next to this one, badged
  // below, so there's no need to also print each one as text here.
  console.log(`LIVE SYNC — typing here mirrors to ${targets.length} pane(s) in tab ${tabId}.`);
  console.log("Press Ctrl-] to stop syncing and close.\n");

  // Badge target panes in Herdr's own UI for the duration of the session,
  // refreshed on a heartbeat so a force-killed session's badge expires
  // instead of lingering forever (see BADGE_TTL_MS comment above).
  for (const p of targets) setPaneStatus(p.pane_id, SYNC_STATUS, BADGE_TTL_MS);
  const heartbeat = setInterval(() => {
    for (const p of targets) setPaneStatus(p.pane_id, SYNC_STATUS, BADGE_TTL_MS);
  }, BADGE_HEARTBEAT_MS);
  heartbeat.unref(); // don't keep the process alive just for this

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
    clearInterval(heartbeat);
    for (const p of targets) clearPaneStatus(p.pane_id);
  }

  console.log("\n\nlive-sync-panes: sync stopped.");
}

main().catch((e: unknown) => {
  console.error(`live-sync-panes: unexpected error: ${e instanceof Error ? e.stack : e}`);
  process.exitCode = 1;
});
