"use client";

// apps/mixtape/src/components/common/FocusPanes.tsx
//
// Side-by-side panes where one is focused (85% by default) and the rest are narrow strips.
// Click anywhere in a narrow strip, or press Enter or Space on it, to focus it. Esc in a
// focused non-home pane returns to the home pane. On small screens the panes become tabs.
// Every pane stays mounted, so the editor keeps its typing while the preview is focused.
//
// The behaviour was first built inline in the Workbench's four lanes
// (components/workbench/WorkbenchCurationWorkArea.tsx); this is its second consumer, the Course
// Blank Page. The Workbench is not migrated here. Widths live in focusPaneLayout.ts.
// puddlejump zz/plan-course-edit-preview-surface-2026-12-08.md, section 3.1.

import { Children, isValidElement, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import { Box, Button, HStack, Text } from "@chakra-ui/react";
import { computePaneWidths, FOCUS_PANES_CONFIG, type FocusPanesConfig } from "./focusPaneLayout";

export interface FocusPaneProps {
  id: string;
  /** Names the pane for the tab, the strip and the screen reader. */
  label: string;
  /** This pane's share of the narrow width, against its siblings (default 1). */
  weight?: number;
  /** What the narrow strip shows (a rail, a count). Defaults to the label, turned sideways. */
  collapsed?: ReactNode;
  /** The pane's full content. It stays mounted while the pane is narrow. */
  children: ReactNode;
}

/** A marker: FocusPanes reads its props. Render it only as a direct child of FocusPanes. */
export function FocusPane(_props: FocusPaneProps): null {
  return null;
}

interface FocusPanesProps {
  focused: string;
  onFocus: (id: string) => void;
  /** The pane Esc returns to; defaults to the first. */
  homeId?: string;
  /** Overrides the default split for this surface. */
  config?: FocusPanesConfig;
  h?: string;
  minH?: string;
  children: ReactNode;
}

const SIDEWAYS = { writingMode: "vertical-rl", transform: "rotate(180deg)" } as const;

export function FocusPanes({ focused, onFocus, homeId, config = FOCUS_PANES_CONFIG, h, minH, children }: FocusPanesProps) {
  const panes = Children.toArray(children).filter(
    (c): c is ReactElement<FocusPaneProps> => isValidElement(c) && c.type === FocusPane,
  );
  const ids = panes.map((p) => p.props.id);
  const widths = computePaneWidths(ids, focused, config, panes.map((p) => p.props.weight ?? 1));
  const home = homeId ?? ids[0];

  const onPaneKeyDown = (id: string) => (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === "Escape" && id === focused && id !== home) {
      e.stopPropagation();
      onFocus(home);
    }
  };

  return (
    <Box className="fpn-root" display="flex" flexDir={{ base: "column", md: "row" }} h={h} minH={minH}>
      {/* Small screens: tabs, one pane at a time. */}
      <HStack role="tablist" aria-label="Panes" display={{ base: "flex", md: "none" }} gap={1} pb={2}>
        {panes.map((p) => (
          <Button
            key={p.props.id}
            role="tab"
            aria-selected={p.props.id === focused}
            size="xs"
            variant={p.props.id === focused ? "solid" : "outline"}
            onClick={() => onFocus(p.props.id)}
          >
            {p.props.label}
          </Button>
        ))}
      </HStack>

      {panes.map((p, i) => {
        const { id, label, collapsed, children: body } = p.props;
        const isFocused = id === focused;
        return (
          <Box
            key={id}
            className="fpn-pane"
            data-pane={id}
            data-focused={isFocused ? "true" : "false"}
            w={{ base: "100%", md: `${widths[i]}%` }}
            flex={{ base: "1 1 auto", md: "0 0 auto" }}
            minW={0}
            minH={0}
            display={{ base: isFocused ? "flex" : "none", md: "flex" }}
            flexDir="column"
            position="relative"
            overflow="hidden"
            borderLeft={i > 0 ? { base: "none", md: "1px solid" } : undefined}
            borderColor="border.muted"
            pl={i > 0 ? { base: 0, md: 3 } : 0}
            pr={i < panes.length - 1 ? { base: 0, md: 3 } : 0}
            transition="width 0.2s ease"
            _motionReduce={{ transition: "none" }}
            onKeyDown={onPaneKeyDown(id)}
          >
            {/* Focused: the full content. */}
            <Box display={isFocused ? "flex" : "none"} flexDir="column" flex="1" minH={0} minW={0}>
              {body}
            </Box>
            {/* Narrow: one button, so a click anywhere (or Enter or Space) focuses it. The content stays mounted above. */}
            {!isFocused && (
              <Box
                role="button"
                tabIndex={0}
                aria-expanded={false}
                aria-label={`Expand ${label}`}
                display={{ base: "none", md: "flex" }}
                flexDir="column"
                alignItems="center"
                justifyContent="flex-start"
                gap={2}
                flex="1"
                minH={0}
                py={2}
                cursor="pointer"
                color="fg.muted"
                _hover={{ bg: "bg.muted" }}
                _focusVisible={{ outline: "2px solid", outlineColor: "border.emphasized" }}
                onClick={() => onFocus(id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onFocus(id);
                  }
                }}
              >
                {collapsed ?? <Text fontSize="sm" style={SIDEWAYS}>{label}</Text>}
              </Box>
            )}
          </Box>
        );
      })}
    </Box>
  );
}

export default FocusPanes;
