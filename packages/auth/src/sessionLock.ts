/** Serialize refresh-cookie writes between tabs on the same browser origin.
 * Tokens remain in memory / HttpOnly cookies; nothing is stored in localStorage.
 * Older browsers and native clients retain the caller's in-process coordination.
 */
export async function acquireAuthCookieLock(): Promise<() => void> {
  if (typeof navigator === 'undefined' || !navigator.locks) return () => {};

  let release!: () => void;
  const released = new Promise<void>(resolve => { release = resolve; });
  await new Promise<void>((acquired, reject) => {
    void navigator.locks.request('mixtape-auth-cookie', async () => {
      acquired();
      await released;
    }).catch(reject);
  });
  return release;
}
