import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clearPaneStatus,
  formatPaneLabel,
  listPanes,
  METADATA_SOURCE,
  parsePaneListPayload,
  resolveTargetTabId,
  resolveTargets,
  runHerdr,
  setPaneStatus,
  type Pane,
} from "../src/lib.ts";

const paneA: Pane = { pane_id: "wN:p1", tab_id: "wN:t1", cwd: "/a" };
const paneB: Pane = { pane_id: "wN:p2", tab_id: "wN:t1", cwd: "/b" };
const paneOtherTab: Pane = { pane_id: "wN:p3", tab_id: "wN:t2", cwd: "/c" };

test("parsePaneListPayload extracts result.panes", () => {
  const payload = JSON.stringify({ result: { panes: [paneA, paneB] } });
  assert.deepEqual(parsePaneListPayload(payload), [paneA, paneB]);
});

test("parsePaneListPayload rejects invalid JSON", () => {
  assert.throws(() => parsePaneListPayload("not json"), /could not parse/);
});

test("parsePaneListPayload rejects missing panes array", () => {
  assert.throws(() => parsePaneListPayload(JSON.stringify({ result: {} })), /missing result\.panes/);
});

test("resolveTargetTabId prefers an explicit hint", () => {
  const tabId = resolveTargetTabId([paneA, paneB], { tabIdHint: "explicit:tab" });
  assert.equal(tabId, "explicit:tab");
});

test("resolveTargetTabId falls back to the caller's own pane", () => {
  const tabId = resolveTargetTabId([paneA, paneOtherTab], { selfPaneId: paneA.pane_id });
  assert.equal(tabId, paneA.tab_id);
});

test("resolveTargetTabId falls back to the focused pane", () => {
  const focused: Pane = { ...paneOtherTab, focused: true };
  const tabId = resolveTargetTabId([paneA, focused], {});
  assert.equal(tabId, focused.tab_id);
});

test("resolveTargetTabId returns null when nothing matches", () => {
  assert.equal(resolveTargetTabId([paneA, paneB], {}), null);
});

test("resolveTargets keeps only same-tab panes, excluding self", () => {
  const targets = resolveTargets([paneA, paneB, paneOtherTab], "wN:t1", paneA.pane_id);
  assert.deepEqual(targets, [paneB]);
});

test("resolveTargets returns everyone in the tab when selfPaneId is null", () => {
  const targets = resolveTargets([paneA, paneB, paneOtherTab], "wN:t1", null);
  assert.deepEqual(targets, [paneA, paneB]);
});

test("formatPaneLabel includes cwd when present", () => {
  assert.equal(formatPaneLabel(paneA), "  wN:p1  (/a)");
});

test("formatPaneLabel omits the parens when cwd is missing", () => {
  assert.equal(formatPaneLabel({ pane_id: "wN:p9", tab_id: "wN:t1" }), "  wN:p9");
});

test("setPaneStatus builds a report-metadata command with --source and --custom-status", () => {
  let capturedArgs: string[] = [];
  setPaneStatus("wN:p2", "⇄ live-sync", undefined, (args) => {
    capturedArgs = args;
    return { status: 0, stdout: "", stderr: "" };
  });
  assert.deepEqual(capturedArgs, [
    "pane",
    "report-metadata",
    "wN:p2",
    "--source",
    METADATA_SOURCE,
    "--custom-status",
    "⇄ live-sync",
  ]);
});

test("setPaneStatus appends --ttl-ms when given a TTL", () => {
  let capturedArgs: string[] = [];
  setPaneStatus("wN:p2", "→ broadcast", 2500, (args) => {
    capturedArgs = args;
    return { status: 0, stdout: "", stderr: "" };
  });
  assert.deepEqual(capturedArgs.slice(-2), ["--ttl-ms", "2500"]);
});

test("clearPaneStatus builds a report-metadata command with --clear-custom-status", () => {
  let capturedArgs: string[] = [];
  clearPaneStatus("wN:p2", (args) => {
    capturedArgs = args;
    return { status: 0, stdout: "", stderr: "" };
  });
  assert.deepEqual(capturedArgs, [
    "pane",
    "report-metadata",
    "wN:p2",
    "--source",
    METADATA_SOURCE,
    "--clear-custom-status",
  ]);
});

test("runHerdr maps a successful spawn result", () => {
  const res = runHerdr(["pane", "list"], () => ({
    pid: 1,
    output: [null, "stdout-text", ""],
    stdout: "stdout-text",
    stderr: "",
    status: 0,
    signal: null,
  }));
  assert.deepEqual(res, { status: 0, stdout: "stdout-text", stderr: "", error: undefined });
});

test("runHerdr surfaces a spawn error (e.g. herdr not on PATH)", () => {
  const spawnError = new Error("ENOENT");
  const res = runHerdr(["pane", "list"], () => ({
    pid: 0,
    output: [null, "", ""],
    stdout: "",
    stderr: "",
    status: null,
    signal: null,
    error: spawnError,
  }));
  assert.equal(res.error, spawnError);
});

test("listPanes parses the output of an injected successful run", () => {
  const panes = listPanes(() => ({
    status: 0,
    stdout: JSON.stringify({ result: { panes: [paneA] } }),
    stderr: "",
  }));
  assert.deepEqual(panes, [paneA]);
});

test("listPanes throws with stderr context on a non-zero exit", () => {
  assert.throws(
    () => listPanes(() => ({ status: 1, stdout: "", stderr: "socket not found" })),
    /exited with 1: socket not found/,
  );
});

test("listPanes throws when the herdr binary itself failed to spawn", () => {
  assert.throws(
    () => listPanes(() => ({ status: null, stdout: "", stderr: "", error: new Error("ENOENT") })),
    /failed to run/,
  );
});
