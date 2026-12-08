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
  /** Share the companion pane takes while it is open beside the primary, in percent. */
  companionPct: number;
}

/** The one place to change the default split (CTO, 2026-12-08: 85 and 15; companion 37.5; easily configurable). */
export const FOCUS_PANES_CONFIG: FocusPanesConfig = { focusedPct: 85, companionPct: 37.5 };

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

// ---------------------------------------------------------------------------------------------
// The companion pane (CTO, 2026-12-08). One pane may be the *companion*, the middle one, a working
// venue beside whatever you are doing. Clicking it opens it next to the primary pane instead of
// replacing it: with three panes and the defaults, primary 55 / companion 37.5 / the rest 7.5.
// The layout is { primary, companion }; transitions are a pure function so they are easy to test.
// ---------------------------------------------------------------------------------------------

export interface FocusLayout {
  /** The pane with the most width. */
  primary: string;
  /** The companion pane while it is open beside the primary, else null. */
  companion: string | null;
}

const MIN_COMPANION_PCT = 20;
const MAX_COMPANION_PCT = 45;

export function clampCompanionPct(pct: number): number {
  if (!Number.isFinite(pct)) return FOCUS_PANES_CONFIG.companionPct;
  return Math.min(MAX_COMPANION_PCT, Math.max(MIN_COMPANION_PCT, pct));
}

/**
 * What a click on pane `clicked` does. `companionId` names the companion pane, if there is one.
 *  - the companion, closed: open it beside the primary (the primary keeps its place, shrinks);
 *  - the companion, open: close it (back to the primary alone);
 *  - the primary: nothing (it is already open);
 *  - any other pane: it becomes the primary; an open companion stays open beside it.
 */
export function nextLayout(current: FocusLayout, clicked: string, companionId: string | null): FocusLayout {
  if (companionId !== null && clicked === companionId) {
    if (current.primary === companionId) return current;
    return { primary: current.primary, companion: current.companion === companionId ? null : companionId };
  }
  if (clicked === current.primary) return current;
  return { primary: clicked, companion: current.companion };
}

/** Open the companion without toggling it (for example, when its content has just become needed). */
export function openCompanion(current: FocusLayout, companionId: string): FocusLayout {
  if (current.primary === companionId) return current;
  return { primary: current.primary, companion: companionId };
}

/**
 * What Esc does inside an open pane: step back one. A primary that is not home returns home; at
 * home, an open companion closes. Otherwise nothing changes.
 */
export function stepBack(current: FocusLayout, home: string): FocusLayout {
  if (current.primary !== home) return { primary: home, companion: current.companion };
  if (current.companion !== null) return { primary: current.primary, companion: null };
  return current;
}

/**
 * Width of each pane, in percent, in the order given, for a layout. With no companion open this is
 * computePaneWidths. With one open, the companion takes companionPct, the panes that are neither
 * take their usual narrow shares, and the primary takes what is left (three panes, defaults:
 * 55 / 37.5 / 7.5).
 */
export function computeLayoutWidths(
  keys: readonly string[],
  layout: FocusLayout,
  config: FocusPanesConfig = FOCUS_PANES_CONFIG,
  weights?: readonly number[],
): number[] {
  const companion = layout.companion;
  if (companion === null || !keys.includes(companion) || !keys.includes(layout.primary) || companion === layout.primary) {
    return computePaneWidths(keys, layout.primary, config, weights);
  }
  const narrow = computePaneWidths(keys, layout.primary, config, weights); // narrow shares come from here
  const companionPct = clampCompanionPct(config.companionPct);
  const bystanders = keys.reduce((sum, k, i) => (k === layout.primary || k === companion ? sum : sum + narrow[i]), 0);
  const primaryPct = 100 - companionPct - bystanders;
  return keys.map((k, i) => (k === layout.primary ? primaryPct : k === companion ? companionPct : narrow[i]));
}

/**
 * Close the companion (a click on blank space inside it). If it was open beside a primary, the
 * primary stays; if it was itself the primary (tabs), the home pane takes over.
 */
export function closeCompanion(current: FocusLayout, companionId: string, home: string): FocusLayout {
  if (current.primary === companionId) return { primary: home, companion: null };
  if (current.companion === companionId) return { primary: current.primary, companion: null };
  return current;
}
