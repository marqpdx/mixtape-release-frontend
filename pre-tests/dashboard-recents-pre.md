# Dashboard recent groups

Run from frontend root: `node pre-tests/dashboard-recents.cjs`.
Requires the existing TypeScript/Playwright dependencies and installed Chromium.
No services, environment configuration or real accounts are needed. All HTTP is intercepted.

The real tracker, React hooks and GroupsTable run against inert Chakra, API, router and
UniversalDataTable adapters. Checks cover ordering and table preserveOrder, manual sorts,
same-tab and cross-tab changes, account isolation, foreground interactions in long-open
group pages, background inactivity, malformed timestamps, legacy history and blocked writes.
This is a behavior check, not visual styling or a live invitation/draft-save integration test.

Dashboard My Groups starts as a flat Recently Used list. Its sidebar uses the same ordering.
Visited groups sort by the member's latest local foreground use, then unvisited groups by
name, with slug as a deterministic tie-break. Group updated_at never substitutes for usage.
The full list still allows explicit alphabetical/date sorting and the hierarchy view.
Dashboard sort choices last until the list remounts, when Recently Used is the default.

History is scoped by account ID and group slug, with separate browser-storage entries so
concurrent tabs cannot replace each other's group entries. Old unscoped history is ignored
because it cannot be attributed to an account. Tracking starts with use after this change;
it does not reconstruct prior invitations/writing or synchronize across devices.
Foreground navigation, focus and pointer/keyboard activity record use, at most once per
second; idle/background tabs have no timer that keeps promoting a group. Opening group
work areas for writing or invitations counts as use; successful writes are not separately
inferred from backend activity. Private/blocked storage degrades to alphabetical ordering.

CTO acceptance after deployment: use two groups from different tabs, return to Dashboard,
and verify the sidebar and full My Groups list show the latest used group first. Verify
signing into another account starts with that account's own history. No backend changes
or migrations are required; rollback is redeploying the prior frontend version.
