// apps/mixtape/src/components/common/focusPaneLayout.ts
//
// The numbers behind FocusPanes, kept free of React so they are easy to change and to test.
// One pane is "focused" and takes focusedPct of the width; the others share the rest equally.
// Two panes at 85 give 85 / 15; four panes give 85 / 5 / 5 / 5 (the Workbench's lanes).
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
): number[] {
  const n = keys.length;
  if (n === 0) return [];
  if (n === 1) return [100];
  if (focused === null || !keys.includes(focused)) return keys.map(() => 100 / n);
  const focusedPct = clampFocusedPct(config.focusedPct);
  const others = (100 - focusedPct) / (n - 1);
  return keys.map((k) => (k === focused ? focusedPct : others));
}
