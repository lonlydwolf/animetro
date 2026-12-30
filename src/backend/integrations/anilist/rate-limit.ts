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
// asked, so a logout leaves it. It is read again before every wait and judged on its own, next to what this page heard
// itself, and the later of the two deadlines counts: it can make this page wait longer, never shorter. Damaged, over or
// from the future (the clock was set back), it says nothing, so a page never waits longer than MAX_WAIT for it.
const KEY = 'animetro.rate';
interface Heard { left: number; limit: number; resetAt: number; pausedUntil: number; heardAt: number }
const mine = (): Heard => ({ left, limit, resetAt, pausedUntil, heardAt });
function others(): Heard {
  let k: Partial<Record<keyof Heard, unknown>> = {};
  try { k = (JSON.parse(store.get(KEY) ?? 'null') ?? {}) as typeof k; } catch { /* not ours: ignored */ }
  const now = Date.now(), time = (t: unknown, latest: number) => (typeof t === 'number' && t <= latest ? t : NaN);
  const count = { left: k.left as number, limit: k.limit as number, resetAt: time(k.resetAt, now + MAX_WAIT), heardAt: time(k.heardAt, now) };
  const over = !Object.values(count).every(Number.isFinite) || now >= count.heardAt + MAX_WAIT;
  return { ...(over ? { left: Infinity, limit: 0, resetAt: 0, heardAt: 0 } : count), pausedUntil: time(k.pausedUntil, now + MAX_WAIT) || 0 };
}
const tellOthers = (heard: Heard): void => store.set(KEY, JSON.stringify(heard));

// ms until X-RateLimit-Reset, or null if it's missing or already past
function untilReset(res: Response): number | null {
  const reset = num(res, 'X-RateLimit-Reset');
  const ms = reset == null ? 0 : reset * 1000 - Date.now();
  return ms > 0 ? bound(ms) : null;
}
// soft: wait while running low (inside the margin). A request whose room was booked with reserve() isn't held for
// the margin, only for a 429 pause or AniList saying none are left at all.
const low = (soft = true, heard = mine()) => heard.left <= (soft ? margin(heard.limit) : 0);
export const waitUntil = (soft = true) => Math.max(...[mine(), others()].map(h => Math.max(h.pausedUntil, low(soft, h) ? h.resetAt : 0)));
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
  const room = (h: Heard) => h.left - n >= margin(h.limit);
  // the window we last heard about ends at AniList's Reset if it sent one, at the latest a minute after we heard
  const ends = (h: Heard) => (low(true, h) && h.resetAt ? h.resetAt : h.heardAt + WINDOW);
  for (;;) {
    const until = Math.max(...[mine(), others()].map(h => Math.max(h.pausedUntil, room(h) ? 0 : ends(h))));
    if (Date.now() >= until) break;
    dispatchEvent(new CustomEvent('ratelimit', { detail: Math.ceil((until - Date.now()) / 1000) }));
    await sleep(until - Date.now());
  }
  if (!room(mine())) left = Infinity; // that window is over: the next response says how many are really left
  if (left !== Infinity) left -= n;
  const heard = others();
  if (heard.left !== Infinity && room(heard)) tellOthers({ ...heard, left: heard.left - n });
}
export function track(res: Response): void {
  const lim = num(res, 'X-RateLimit-Limit');
  if (lim != null && lim > 0) limit = lim;
  const n = num(res, 'X-RateLimit-Remaining');
  const reset = untilReset(res);
  if (res.status === 429) {
    // refused: pause everything until the reset, however we can learn it
    const after = num(res, 'Retry-After');
    pausedUntil = Math.max(pausedUntil, Date.now() + (reset ?? (after != null && after > 0 ? bound(after * 1000) : FALLBACK_WAIT)));
    const heard = others();
    tellOthers({ ...heard, pausedUntil: Math.max(pausedUntil, heard.pausedUntil) });
    return;
  }
  if (n == null) return;
  left = n;
  heardAt = Date.now();
  // running low. AniList usually only sends Reset once you're out; without it, assume the window ends in a minute
  if (low()) {
    if (reset != null) resetAt = Date.now() + reset;
    else if (Date.now() >= resetAt) resetAt = Date.now() + WINDOW;
  }
  tellOthers({ ...mine(), pausedUntil: Math.max(pausedUntil, others().pausedUntil) }); // another tab's refusal still stands
}
