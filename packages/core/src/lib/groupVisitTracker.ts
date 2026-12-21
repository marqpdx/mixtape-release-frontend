const PREFIX = "mx:group-visits:v2:";
export const GROUP_VISITS_CHANGED = "mx:group-visits-changed";

const accountPrefix = (accountId: string): string => `${PREFIX}${encodeURIComponent(accountId)}:`;

/** Browser-local, account-scoped history; one key per group avoids cross-tab lost updates. */
export function recordGroupVisit(slug: string, accountId: string): void {
  if (!slug || !accountId) return;
  try {
    localStorage.setItem(`${accountPrefix(accountId)}${encodeURIComponent(slug)}`, String(Date.now()));
    window.dispatchEvent(new Event(GROUP_VISITS_CHANGED));
  } catch {
    // Storage may be blocked or full; group navigation must still work.
  }
}

export function getGroupVisitTimes(accountId: string): Record<string, number> {
  const visits: Record<string, number> = Object.create(null);
  if (!accountId) return visits;
  try {
    const prefix = accountPrefix(accountId);
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(prefix)) continue;
      const time = Number(localStorage.getItem(key));
      if (!Number.isFinite(time) || time <= 0 || time > Date.now()) continue;
      try { visits[decodeURIComponent(key.slice(prefix.length))] = time; }
      catch { /* Ignore malformed keys. */ }
    }
  } catch { /* No history when storage is unavailable. */ }
  return visits;
}

export function sortGroupsByRecentVisit<T extends { slug: string; title: string }>(
  groups: readonly T[], visits: Record<string, number>,
): T[] {
  return [...groups].sort((a, b) =>
    (visits[b.slug] || 0) - (visits[a.slug] || 0)
    || a.title.localeCompare(b.title) || a.slug.localeCompare(b.slug),
  );
}
