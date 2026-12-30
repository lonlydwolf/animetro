// Staying inside AniList's rate limit: every request waits here first, and every response is counted here.
import { store } from '../../../platform/storage.js';

// gql() announces rate-limit waits as a 'ratelimit' event on window, with the seconds left as its detail.
declare global { interface WindowEventMap { ratelimit: CustomEvent<number> } }

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

// AniList says how many requests are left in this window (X-RateLimit-Remaining, out of X-RateLimit-Limit,
// which it lowers when it's busy) and, once you're out, when the window resets (X-RateLimit-Reset, unix
// seconds). Two reasons to wait, one place that waits (gate()), once per request:
// - refused (429): a hard deadline, pausedUntil. Only ever moves later: a success from a request that was
//   already in flight says nothing about the refusal, so it can't lift it.
// - running low: left/resetAt, refreshed by every response.
// Retry-After is only a fallback, since AniList doesn't expose it to browsers (CORS).
let left = Infinity, limit = 0, resetAt = 0, pausedUntil = 0, heardAt = 0; // heardAt: when a response last said how many are left
const WINDOW = 60_000; // AniList counts per minute
const MIN_WAIT = 1_000, MAX_WAIT = 65_000, FALLBACK_WAIT = 15_000;
// room for requests already in flight: a tenth of the limit, whatever AniList currently says it is
const margin = (of = limit) => (of ? Math.max(1, Math.ceil(of / 10)) : 3);
const num = (res: Response, name: string): number | null => { const v = res.headers.get(name); return v == null || v.trim() === '' || !isFinite(+v) ? null : +v; };
const bound = (ms: number) => Math.min(Math.max(ms, MIN_WAIT), MAX_WAIT);

// AniList counts per computer, not per page. So what its last answer said is kept for the next page and for other tabs
// too, or each would start as if nothing had been asked and run into the limit. Numbers and times only, nothing about who
// asked, so a logout leaves it. It is read again before every wait, and can only make this page wait longer, never
// shorter: what this page heard itself still counts. Anything over, from the future (the clock was set back) or that
// doesn't look right is ignored, so a page never waits longer than MAX_WAIT for it.
const KEY = 'animetro.rate';
interface Kept { left: number; limit: number; resetAt: number; pausedUntil: number; heardAt: number }
function hearOthers(): void {
  let k: Partial<Kept> | null = null;
  try { k = JSON.parse(store.get(KEY) ?? 'null') as Partial<Kept> | null; } catch { /* not ours: ignored */ }
  const now = Date.now(), soon = (t: unknown): t is number => typeof t === 'number' && t > now && t <= now + MAX_WAIT;
  if (!k) return;
  if (soon(k.pausedUntil)) pausedUntil = Math.max(pausedUntil, k.pausedUntil);
  if (typeof k.left !== 'number' || typeof k.limit !== 'number' || typeof k.heardAt !== 'number' || !(k.left < left) || k.heardAt > now) return;
  const few = k.left <= margin(k.limit);
  if (few ? !soon(k.resetAt) : now >= k.heardAt + WINDOW) return; // that window is over
  ({ left, limit, heardAt } = k as Kept);
  if (few) resetAt = Math.max(resetAt, k.resetAt!); // soon() just checked it
}
const tellOthers = (): void => store.set(KEY, JSON.stringify({ left, limit, resetAt, pausedUntil, heardAt } satisfies Kept));

// ms until X-RateLimit-Reset, or null if it's missing or already past
function untilReset(res: Response): number | null {
  const reset = num(res, 'X-RateLimit-Reset');
  const ms = reset == null ? 0 : reset * 1000 - Date.now();
  return ms > 0 ? bound(ms) : null;
}
// soft: wait while running low (inside the margin). A request whose room was booked with reserve() isn't held for
// the margin, only for a 429 pause or AniList saying none are left at all.
const low = (soft = true) => left <= (soft ? margin() : 0);
export const waitUntil = (soft = true) => { hearOthers(); return Math.max(pausedUntil, low(soft) ? resetAt : 0); };
export async function gate(soft = true) {
  // a loop: a 429 that lands during the wait can move the deadline later
  for (let until = waitUntil(soft); Date.now() < until; until = waitUntil(soft)) {
    dispatchEvent(new CustomEvent('ratelimit', { detail: Math.ceil((until - Date.now()) / 1000) }));
    await sleep(until - Date.now());
  }
  if (low(soft)) left = Infinity; // new window; the next response says how many are really left
}

// Book room for `n` requests that must go out back to back, such as a check and the save it allows: wait (before
// the first of them, never between) until a 429 pause is over and n more would still leave the margin, then count
// them as used, so other requests see that budget as taken while they're on their way. Send them with
// { reserved: true }.
export async function reserve(n: number): Promise<void> {
  for (;;) {
    hearOthers();
    let until = pausedUntil;
    if (left - n < margin()) {
      // the window we last heard about ends at AniList's Reset if it sent one, at the latest a minute after we heard
      const ends = left <= margin() && resetAt ? resetAt : heardAt + WINDOW;
      if (Date.now() >= ends) left = Infinity; // it's over: the next response says how many are really left
      else until = Math.max(until, ends);
    }
    if (Date.now() >= until) break;
    dispatchEvent(new CustomEvent('ratelimit', { detail: Math.ceil((until - Date.now()) / 1000) }));
    await sleep(until - Date.now());
  }
  if (left !== Infinity) left -= n;
}
export function track(res: Response): void {
  hearOthers(); // so that a pause another tab was given isn't written over
  const lim = num(res, 'X-RateLimit-Limit');
  if (lim != null && lim > 0) limit = lim;
  const n = num(res, 'X-RateLimit-Remaining');
  const reset = untilReset(res);
  if (res.status === 429) {
    // refused: pause everything until the reset, however we can learn it
    const after = num(res, 'Retry-After');
    pausedUntil = Math.max(pausedUntil, Date.now() + (reset ?? (after != null && after > 0 ? bound(after * 1000) : FALLBACK_WAIT)));
    tellOthers();
    return;
  }
  if (n == null) return;
  left = n;
  heardAt = Date.now();
  if (left > margin()) { tellOthers(); return; }
  // running low. AniList usually only sends Reset once you're out; without it, assume the window ends in a minute
  if (reset != null) resetAt = Date.now() + reset;
  else if (Date.now() >= resetAt) resetAt = Date.now() + WINDOW;
  tellOthers();
}
