import { config } from '../../config/env';

/** Anonymous public reads never send a retained production token to the local demo. */
export async function publicCommonsGet<T>(path: string, params?: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const url = new URL(path, config.apiUrl.replace(/\/$/, '') + '/');
  if (params) Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, 15000);
  try {
    const response = await fetch(url.href, { headers: { Accept: 'application/json' }, credentials: 'omit', signal: controller.signal });
    if (!response.ok) throw new Error(response.status === 404 ? 'This public page is not available.' : 'The public page could not be loaded. Please try again.');
    return await response.json() as T;
  } catch (error) {
    if (controller.signal.aborted && !signal?.aborted) throw new Error('The public page took too long to respond. Please try again.');
    throw error;
  } finally {
    clearTimeout(timer); signal?.removeEventListener('abort', abort);
  }
}
