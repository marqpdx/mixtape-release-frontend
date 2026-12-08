// The numbers behind FocusPanes (apps/mixtape/src/components/common/focusPaneLayout.ts).
// Run: node --experimental-strip-types --test pre-tests/focus-panes.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clampFocusedPct,
  computePaneWidths,
  FOCUS_PANES_CONFIG,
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
