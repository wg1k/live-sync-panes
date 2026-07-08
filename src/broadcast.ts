#!/usr/bin/env node
// Broadcast one command to every pane in the current tab.
//
// Runs as a Herdr overlay pane (see herdr-plugin.toml). It figures out which
// tab it was opened in, lists the sibling panes in that tab, prompts once for
// a command, then runs that command in every sibling pane via `herdr pane run`.

import readline from "node:readline";
import {
  clearPaneStatus,
  listPanes,
  resolveTargetTabId,
  resolveTargets,
  runHerdr,
  setPaneStatus,
  SELF_PANE_ID,
} from "./lib.ts";

// Auto-clearing flash badge, milliseconds. No need to track/clear it
// ourselves since this is a one-shot action, not a session.
const BROADCAST_BADGE_TTL_MS = 2500;

// Herdr can force-close this pane directly (e.g. prefix+x), which kills the
// process with SIGKILL -- not interceptable by any process, in any
// language, so there's no handler that can guarantee a clean badge clear.
// The "○ target" badge below therefore always carries a TTL as a safety
// net: worst case (force-closed mid-prompt) it disappears on its own
// instead of lingering forever.
const TARGET_BADGE_TTL_MS = 60_000;

function prompt(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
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
    console.log("live-sync-panes: no other panes in this tab to broadcast to.");
    console.log("Split the tab into multiple panes first, then try again.");
    await prompt("\nPress Enter to close...");
    return;
  }

  // With placement=split, target panes sit right next to this prompt, so
  // badge them instead of printing a redundant text listing here. Every exit
  // path below replaces this with a fresh (also TTL'd) flash, except the
  // no-command-entered abort, which clears it directly.
  for (const p of targets) setPaneStatus(p.pane_id, "○ target", TARGET_BADGE_TTL_MS);

  const command = (await prompt(`Broadcast to ${targets.length} pane(s) in tab ${tabId} — command: `)).trim();
  if (!command) {
    console.log("No command entered. Nothing broadcast.");
    for (const p of targets) clearPaneStatus(p.pane_id);
    return;
  }

  let ok = 0;
  const failures: { paneId: string; reason: string }[] = [];
  for (const p of targets) {
    const res = runHerdr(["pane", "run", p.pane_id, command]);
    if (res.error || res.status !== 0) {
      const reason = res.error ? res.error.message : res.stderr.trim() || `exit ${res.status}`;
      failures.push({ paneId: p.pane_id, reason });
      setPaneStatus(p.pane_id, "✗ failed", BROADCAST_BADGE_TTL_MS);
    } else {
      ok += 1;
      setPaneStatus(p.pane_id, "→ broadcast", BROADCAST_BADGE_TTL_MS);
    }
  }

  console.log(`Ran in ${ok}/${targets.length} pane(s).`);
  if (failures.length > 0) {
    console.log("Failures:");
    for (const f of failures) console.log(`  ${f.paneId}: ${f.reason}`);
    process.exitCode = 1;
  }

  await prompt("\nPress Enter to close...");
}

main().catch((e: unknown) => {
  console.error(`live-sync-panes: unexpected error: ${e instanceof Error ? e.stack : e}`);
  process.exitCode = 1;
});
