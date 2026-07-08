// Shared plumbing for talking to `herdr` and resolving sibling panes.
// Used by broadcast.ts (one-shot) and live.ts (live keystroke sync).
//
// IO (spawning `herdr`) is separated from pure logic (parsing/filtering) so
// the logic can be unit-tested without a real `herdr` binary: every function
// that shells out takes its runner as a parameter, defaulting to the real
// `child_process.spawnSync`.

import { spawnSync, type SpawnSyncReturns } from "node:child_process";

export interface Pane {
  pane_id: string;
  tab_id: string;
  cwd?: string;
  focused?: boolean;
}

export interface HerdrResult {
  status: number | null;
  stdout: string;
  stderr: string;
  error?: Error;
}

export type SpawnFn = (
  command: string,
  args: string[],
) => SpawnSyncReturns<string>;

export const HERDR_BIN = process.env.HERDR_BIN_PATH || "herdr";
export const SELF_PANE_ID = process.env.HERDR_PANE_ID || null;

const defaultSpawn: SpawnFn = (command, args) =>
  spawnSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

/** Run a `herdr` subcommand and normalize its result. */
export function runHerdr(args: string[], spawn: SpawnFn = defaultSpawn): HerdrResult {
  const res = spawn(HERDR_BIN, args);
  return {
    status: res.status,
    stdout: res.stdout || "",
    stderr: res.stderr || "",
    error: res.error,
  };
}

/** Parse the JSON payload of `herdr pane list` into an array of panes. Pure — no IO. */
export function parsePaneListPayload(stdout: string): Pane[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    throw new Error(`could not parse 'pane list' output as JSON: ${message}\n${stdout}`);
  }
  const panes = (parsed as { result?: { panes?: unknown } } | null)?.result?.panes;
  if (!Array.isArray(panes)) {
    throw new Error("unexpected 'pane list' shape: missing result.panes[]");
  }
  return panes as Pane[];
}

/** Fetch all panes via `herdr pane list`. Throws on failure. */
export function listPanes(run: (args: string[]) => HerdrResult = runHerdr): Pane[] {
  const res = run(["pane", "list"]);
  if (res.error) {
    throw new Error(`failed to run '${HERDR_BIN} pane list': ${res.error.message}`);
  }
  if (res.status !== 0) {
    throw new Error(`'${HERDR_BIN} pane list' exited with ${res.status}: ${res.stderr.trim()}`);
  }
  return parsePaneListPayload(res.stdout);
}

export interface TargetTabHint {
  /** Explicit tab id, e.g. from $HERDR_TAB_ID. Wins if present. */
  tabIdHint?: string;
  /** This overlay's own pane id, e.g. from $HERDR_PANE_ID. */
  selfPaneId?: string | null;
}

/**
 * Decide which tab to target: prefer an explicit hint, then this pane's own
 * tab, then whichever pane is currently focused. Pure — no env access.
 */
export function resolveTargetTabId(panes: Pane[], hint: TargetTabHint = {}): string | null {
  if (hint.tabIdHint) return hint.tabIdHint;
  if (hint.selfPaneId) {
    const self = panes.find((p) => p.pane_id === hint.selfPaneId);
    if (self) return self.tab_id;
  }
  const focused = panes.find((p) => p.focused);
  return focused ? focused.tab_id : null;
}

/** Sibling panes = same tab, excluding the given pane (usually the caller's own overlay). */
export function resolveTargets(panes: Pane[], tabId: string, selfPaneId: string | null = null): Pane[] {
  return panes.filter((p) => p.tab_id === tabId && p.pane_id !== selfPaneId);
}

/** Human-readable one-line label for a pane, e.g. "  wN:p2  (/tmp)". */
export function formatPaneLabel(pane: Pane): string {
  return pane.cwd ? `  ${pane.pane_id}  (${pane.cwd})` : `  ${pane.pane_id}`;
}

/**
 * Source id this plugin reports metadata under. `herdr pane report-metadata`
 * requires --source so multiple plugins/agents can each own their own badge
 * on the same pane without clobbering one another.
 */
export const METADATA_SOURCE = "live-sync-panes";

/**
 * Set a visible status badge on a pane (rendered by Herdr's own UI, not
 * printed as terminal text). Pass `ttlMs` for a badge that auto-clears
 * itself after that many milliseconds (good for one-shot "did something"
 * feedback); omit it for a badge that stays until explicitly cleared.
 */
export function setPaneStatus(paneId: string, status: string, ttlMs?: number, run: (args: string[]) => HerdrResult = runHerdr): HerdrResult {
  const args = ["pane", "report-metadata", paneId, "--source", METADATA_SOURCE, "--custom-status", status];
  if (ttlMs !== undefined) args.push("--ttl-ms", String(ttlMs));
  return run(args);
}

/** Clear this plugin's status badge from a pane. */
export function clearPaneStatus(paneId: string, run: (args: string[]) => HerdrResult = runHerdr): HerdrResult {
  return run(["pane", "report-metadata", paneId, "--source", METADATA_SOURCE, "--clear-custom-status"]);
}
