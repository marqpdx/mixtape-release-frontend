// apps/mixtape/src/components/common/focusPaneLayout.ts
//
// The numbers behind FocusPanes, kept free of React so they are easy to change and to test.
// One pane is "focused" and takes focusedPct of the width; the others share the rest in proportion
// to their weights (all 1 by default, so equally). Two panes at 85 give 85 / 15; four give 85 / 5 / 5 / 5
// (the Workbench's lanes); three with weights 2, 2, 1 give 85 / 10 / 5 with the first focused.
// puddlejump zz/plan-course-edit-preview-surface-2026-12-08.md, section 3.1.

export interface FocusPanesConfig {
  /** Share of the width the focused pane takes, in percent. */
  focusedPct: number;
}

/** The one place to change the default split (CTO, 2026-12-08: 85 and 15, easily configurable). */
export const FOCUS_PANES_CONFIG: FocusPanesConfig = { focusedPct: 85 };

// A split outside these bounds would leave one side unusable.
const MIN_FOCUSED_PCT = 50;
const MAX_FOCUSED_PCT = 95;

export function clampFocusedPct(pct: number): number {
  if (!Number.isFinite(pct)) return FOCUS_PANES_CONFIG.focusedPct;
  return Math.min(MAX_FOCUSED_PCT, Math.max(MIN_FOCUSED_PCT, pct));
}

/**
 * Width of each pane, in percent, in the order given. With no focused pane (or one that is
 * not among the keys) the panes share the width equally. A single pane always takes it all.
 */
export function computePaneWidths(
  keys: readonly string[],
  focused: string | null,
  config: FocusPanesConfig = FOCUS_PANES_CONFIG,
  weights?: readonly number[],
): number[] {
  const n = keys.length;
  if (n === 0) return [];
  if (n === 1) return [100];
  if (focused === null || !keys.includes(focused)) return keys.map(() => 100 / n);
  const focusedPct = clampFocusedPct(config.focusedPct);
  // A weight that is missing, zero, negative or not a number counts as 1.
  const w = keys.map((_, i) => (Number.isFinite(weights?.[i]) && (weights?.[i] as number) > 0 ? (weights?.[i] as number) : 1));
  const otherTotal = keys.reduce((sum, k, i) => (k === focused ? sum : sum + w[i]), 0);
  const rest = 100 - focusedPct;
  return keys.map((k, i) => (k === focused ? focusedPct : (rest * w[i]) / otherTotal));
}
