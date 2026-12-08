// The numbers behind FocusPanes (apps/mixtape/src/components/common/focusPaneLayout.ts).
// Run: node --experimental-strip-types --test pre-tests/focus-panes.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clampFocusedPct,
  computeLayoutWidths,
  closeCompanion,
  computePaneWidths,
  FOCUS_PANES_CONFIG,
  nextLayout,
  openCompanion,
  stepBack,
} from "../apps/mixtape/src/components/common/focusPaneLayout.ts";

test("the default split is 85 and 15", () => {
  assert.equal(FOCUS_PANES_CONFIG.focusedPct, 85);
  assert.deepEqual(computePaneWidths(["edit", "preview"], "edit"), [85, 15]);
  assert.deepEqual(computePaneWidths(["edit", "preview"], "preview"), [15, 85]);
});

test("four panes reproduce the Workbench lanes: 85 and three of 5", () => {
  assert.deepEqual(computePaneWidths(["a", "b", "c", "d"], "b"), [5, 85, 5, 5]);
});

test("the split is configurable, per call", () => {
  assert.deepEqual(computePaneWidths(["edit", "preview"], "edit", { focusedPct: 70 }), [70, 30]);
});

test("no focused pane shares the width equally; an unknown one is treated the same", () => {
  assert.deepEqual(computePaneWidths(["a", "b"], null), [50, 50]);
  assert.deepEqual(computePaneWidths(["a", "b", "c", "d"], "nope"), [25, 25, 25, 25]);
});

test("one pane takes everything; no panes give nothing", () => {
  assert.deepEqual(computePaneWidths(["only"], "only"), [100]);
  assert.deepEqual(computePaneWidths([], null), []);
});

test("an unusable split is clamped, and the widths always total 100", () => {
  assert.equal(clampFocusedPct(99), 95);
  assert.equal(clampFocusedPct(10), 50);
  assert.equal(clampFocusedPct(Number.NaN), 85);
  for (const pct of [50, 70, 85, 95, 99, 5]) {
    const w = computePaneWidths(["a", "b", "c"], "a", { focusedPct: pct });
    assert.ok(Math.abs(w.reduce((x, y) => x + y, 0) - 100) < 1e-9);
  }
});

test("weights set the narrow shares: three panes at 2, 2, 1 give 85 / 10 / 5, wherever the focus is", () => {
  const keys = ["edit", "readiness", "preview"];
  const weights = [2, 2, 1];
  assert.deepEqual(computePaneWidths(keys, "edit", FOCUS_PANES_CONFIG, weights), [85, 10, 5]);
  assert.deepEqual(computePaneWidths(keys, "readiness", FOCUS_PANES_CONFIG, weights), [10, 85, 5]);
  assert.deepEqual(computePaneWidths(keys, "preview", FOCUS_PANES_CONFIG, weights), [7.5, 7.5, 85]);
});

test("a bad weight counts as 1, and weights never break the total", () => {
  assert.deepEqual(computePaneWidths(["a", "b", "c"], "a", FOCUS_PANES_CONFIG, [1, 0, Number.NaN]), [85, 7.5, 7.5]);
  const w = computePaneWidths(["a", "b", "c"], "b", { focusedPct: 70 }, [3, 1, 2]);
  assert.ok(Math.abs(w.reduce((x, y) => x + y, 0) - 100) < 1e-9);
});

const K = ["edit", "readiness", "preview"];
const W = (layout) => computeLayoutWidths(K, layout);

test("Blank Page: 85 / 7.5 / 7.5 at rest; preview primary 7.5 / 7.5 / 85", () => {
  assert.deepEqual(W({ primary: "edit", companion: null }), [85, 7.5, 7.5]);
  assert.deepEqual(W({ primary: "preview", companion: null }), [7.5, 7.5, 85]);
});

test("middle opened from the editor: 55 / 37.5 / 7.5; from the preview: 7.5 / 37.5 / 55", () => {
  const fromEdit = nextLayout({ primary: "edit", companion: null }, "readiness", "readiness");
  assert.deepEqual(W(fromEdit), [55, 37.5, 7.5]);
  const fromPreview = nextLayout({ primary: "preview", companion: null }, "readiness", "readiness");
  assert.deepEqual(W(fromPreview), [7.5, 37.5, 55]);
});

test("the companion closes on a second click, stays open when the primary changes", () => {
  const open = { primary: "edit", companion: "readiness" };
  assert.deepEqual(nextLayout(open, "readiness", "readiness"), { primary: "edit", companion: null });
  assert.deepEqual(nextLayout(open, "preview", "readiness"), { primary: "preview", companion: "readiness" });
  assert.equal(nextLayout(open, "edit", "readiness"), open);
});

test("openCompanion and stepBack", () => {
  assert.deepEqual(openCompanion({ primary: "edit", companion: null }, "readiness"), { primary: "edit", companion: "readiness" });
  assert.deepEqual(stepBack({ primary: "preview", companion: "readiness" }, "edit"), { primary: "edit", companion: "readiness" });
  assert.deepEqual(stepBack({ primary: "edit", companion: "readiness" }, "edit"), { primary: "edit", companion: null });
  const rest = { primary: "edit", companion: null };
  assert.equal(stepBack(rest, "edit"), rest);
});

test("layout widths always total 100", () => {
  for (const l of [{ primary: "edit", companion: "readiness" }, { primary: "preview", companion: "readiness" }, { primary: "readiness", companion: null }]) {
    assert.ok(Math.abs(W(l).reduce((a, b) => a + b, 0) - 100) < 1e-9);
  }
});

test("clicking in the open companion closes it, whichever way it was opened", () => {
  assert.deepEqual(closeCompanion({ primary: "edit", companion: "readiness" }, "readiness", "edit"), { primary: "edit", companion: null });
  assert.deepEqual(closeCompanion({ primary: "preview", companion: "readiness" }, "readiness", "edit"), { primary: "preview", companion: null });
  assert.deepEqual(closeCompanion({ primary: "readiness", companion: null }, "readiness", "edit"), { primary: "edit", companion: null });
  const rest = { primary: "edit", companion: null };
  assert.equal(closeCompanion(rest, "readiness", "edit"), rest);
});
