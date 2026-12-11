// Waiting: a pause that a cancel cuts short, and taking turns with the other open tabs. No DOM, no network.
export const cancelled = () => new Error('Cancelled.');
// A wait that a cancel cuts short, so turning sync off stops a login poll right away.
export const sleep = (ms: number, signal?: AbortSignal): Promise<void> => new Promise((resolve, reject) => {
  if (signal?.aborted) { reject(cancelled()); return; }
  const id = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, ms);
  const stop = () => { clearTimeout(id); reject(cancelled()); };
  signal?.addEventListener('abort', stop, { once: true });
});

// ---- one writer, one renewer, across tabs ----------------------------------
// Simkl's one-write-a-second limit is per user, and a renewal invalidates the previous access token, so writes
// and renewals have to take turns across every open tab, not just within this one. Web Locks (Safari, WKWebView,
// Chromium, Firefox) do that; without them, calls at least take turns within this tab.
export const LOCK = { write: 'animetro.simkl.write', renew: 'animetro.simkl.renew' };
const turns = new Map<string, Promise<unknown>>();
export function exclusive<T>(name: string, fn: () => Promise<T>): Promise<T> {
  // navigator (and its locks) may be missing: old browsers, and the tests' stand-in for one
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  if (locks?.request) return locks.request(name, () => fn());
  const run = (turns.get(name) || Promise.resolve()).then(() => fn());
  turns.set(name, run.catch(() => {}));
  return run;
}
