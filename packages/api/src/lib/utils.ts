// packages/api/src/lib/utils.ts

/**
 * Shared API utility functions
 */

/**
 * Unwrap paginated list responses from Django REST Framework
 *
 * Django often returns paginated data as:
 * { results: [...], count: 10, next: null, previous: null }
 *
 * This helper normalizes the response to always return an array,
 * whether the endpoint is paginated or returns a plain array.
 *
 * @param data - Response data from axios (response.data)
 * @returns Array of items
 *
 * @example
 * ```typescript
 * const response = await axiosInstance.get<GroupsListResponse>('/api/groups');
 * const groups = unwrapListResponse<Group>(response.data);
 * ```
 */
export function unwrapListResponse<T>(data: any): T[] {
  // If data has a 'results' property, it's paginated
  if (data && typeof data === 'object' && 'results' in data) {
    return Array.isArray(data.results) ? data.results : [];
  }

  // If data is already an array, return it
  if (Array.isArray(data)) {
    return data;
  }

  // Fallback: empty array
  return [];
}

/** Follow DRF offsets through the original endpoint and request parameters. */
export async function collectOffsetPages<T extends { id: string }>(
  fetchPage: (offset: number) => Promise<T[] | { results: T[]; next: string | null }>,
): Promise<T[]> {
  const items = new Map<string, T>();
  let offset = 0;

  while (true) {
    const page = await fetchPage(offset);
    for (const item of unwrapListResponse<T>(page)) {
      items.set(item.id, item);
    }
    if (Array.isArray(page) || !page.next) return Array.from(items.values());

    const nextOffset = Number(new URL(page.next, 'http://localhost').searchParams.get('offset'));
    if (!Number.isSafeInteger(nextOffset) || nextOffset <= offset) {
      throw new Error('Invalid list pagination offset');
    }
    offset = nextOffset;
  }
}
