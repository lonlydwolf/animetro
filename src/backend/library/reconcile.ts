// Finding out what the changes AniList never confirmed did (see unconfirmed.ts), without ever sending them again.
// Most are settled by reads a page makes anyway: the fresh check before every status or progress save, Check list, and
// Rapid rating's list. A change still open after that gets one automatic check of its own, ever: one fresh, read-only
// lookup as its account, shared by every change due then (up to BATCH shows in one request). Once used, it is never
// used again, whether AniList answered or not, across reloads, restarts and tabs; what's still open after it waits for
// another fresh read, a Check list (checkUnconfirmed()), or its 7 days to run out.
//
// One tab at a time does the automatic checks: the one holding the LEADER lock (Web Locks, shared by every tab of this
// browser), from when it took it until it closes; the next tab takes over then. Only that tab marks a check as used, and
// it marks it right before the request goes out, after every wait (checkList()'s claim), so two tabs can't both spend
// it and nothing is spent on a request that never left. Without Web Locks there is no automatic check at all: the
// changes wait for reads and Check list instead.
// The checks go through checkList(): in the same queue as saves, behind any save or check already waiting, and within
// AniList's rate limit (reserve()), as one request: a 429 is not resent (the change stays open, and gql() pauses). They wait until a change has been over for SETTLE, so a page's own reads come first.
import { me, identity, type Identity } from '../account/index.js';
import { checkList, type CheckDeps, type Rechecked } from './checked-save.js';
import { changes as kept, storedElsewhere, type Changes, type Settled } from './unconfirmed.js';
import { dueAt, provable, SETTLE } from './unconfirmed-rules.js';

export const LEADER = 'animetro.unconfirmed.checker';
export const BATCH = 50; // shows per check: one page of AniList's answer

type Check = (ids: number[], deps: CheckDeps) => Promise<Rechecked>;
interface Locks { request(name: string, callback: () => Promise<void>): Promise<unknown> }
export interface Timer { set(fn: () => void, ms: number): unknown; clear(t: unknown): void }
export interface WatchDeps {
  changes?: Changes;
  identity?: () => Identity | undefined;
  /** Resolves once the page knows who is signed in (me()). */
  ready?: () => Promise<unknown>;
  /** navigator.locks, or null where there is none. */
  locks?: Locks | null;
  check?: Check;
  now?: () => number;
  timer?: Timer;
  /** Calls fn when another tab adds or settles a change. */
  listen?: (fn: () => void) => () => void;
}
const webLocks = (): Locks | null => (typeof navigator !== 'undefined' && navigator.locks ? navigator.locks : null);
const timeouts: Timer = { set: (fn, ms) => setTimeout(fn, ms), clear: t => clearTimeout(t as ReturnType<typeof setTimeout>) };
const writer = (who: Identity | undefined): who is Identity & { riderId: number } => !!who?.canWrite && who.riderId != null;

/**
 * Starts this page's part in the automatic checks: wait to become the tab that does them, then check each change of the
 * signed-in account once, when it's due. Returns a function that stops it (and hands the lock on).
 */
export function watchUnconfirmed({ changes = kept, identity: who = identity, ready = me, locks = webLocks(), check = checkList, now = Date.now, timer = timeouts, listen = storedElsewhere }: WatchDeps = {}): () => void {
  let stopped = false, running = false, waiting: unknown, release: (() => void) | undefined;
  const off: (() => void)[] = [];
  const plan = (): void => {
    if (stopped || running) return;
    if (waiting !== undefined) { timer.clear(waiting); waiting = undefined; }
    const as = who();
    if (!writer(as)) return;
    // not saves still on their way: this page's wake this up when they settle; another page's, when that page writes
    // its end, or (its page closed, which writes nothing) when a look every SETTLE finds its lock gone
    const t = now(), open = changes.list(as);
    const next = Math.min(...open.map(c => {
      const away = changes.flying(c);
      return away === 'here' ? Infinity : away === 'elsewhere' ? Math.max(dueAt(c), t + SETTLE) : dueAt(c);
    }));
    if (next !== Infinity) waiting = timer.set(() => { waiting = undefined; void pass(); }, Math.max(0, next - t));
  };
  const pass = async (): Promise<void> => {
    const as = who();
    if (stopped || running || !writer(as)) return;
    running = true;
    await changes.refresh(); // which saves other pages still have on their way
    running = false;
    if (stopped) return;
    const due = (): Map<number, string[]> => { // show -> its changes due now, still unclaimed
      const by = new Map<number, string[]>(), t = now();
      for (const c of changes.list(as)) if (dueAt(c) <= t && !changes.flying(c)) by.set(c.media, [...(by.get(c.media) ?? []), c.id]);
      return by;
    };
    const media = [...due().keys()].sort((a, b) => a - b).slice(0, BATCH);
    if (!media.length) { plan(); return; }
    running = true;
    try {
      await check(media, {
        identity: who, changes, now,
        // right before the request: still the same account, and the changes not settled or claimed meanwhile
        claim: ids => {
          const still = who();
          if (!writer(still) || still.riderId !== as.riderId || still.account !== as.account) return [];
          const open = due();
          const got = new Set(changes.claim(as.riderId, ids.flatMap(id => open.get(id) ?? [])).map(c => c.media));
          return ids.filter(id => got.has(id));
        },
      });
    } catch { /* a check that failed leaves its changes open; their automatic check is spent */ } finally {
      running = false;
      plan();
    }
  };
  void (async () => {
    await ready().catch(() => {});
    if (stopped || !locks) return;
    await locks.request(LEADER, () => new Promise<void>(done => {
      release = done;
      if (stopped) { done(); return; }
      off.push(changes.on({ changed: plan }), listen(plan));
      plan();
    }));
  })();
  return () => {
    stopped = true;
    if (waiting !== undefined) timer.clear(waiting);
    for (const f of off.splice(0)) f();
    release?.();
  };
}

/**
 * Check list for every change of the signed-in account AniList never confirmed and a read can find out about: fresh,
 * read-only lookups as that account (BATCH shows each), whenever asked. Saves still on their way aren't asked about: no
 * read can settle them yet. Doesn't use up anything. Resolves with what it settled, whether every lookup was answered
 * (read; false too if nobody who can write is signed in), and whether the account changed meanwhile (it stops there).
 * A lookup that got no answer doesn't stop the next one, and leaves its changes open.
 */
export async function checkUnconfirmed({ changes = kept, identity: who = identity, check = checkList, now = Date.now }: Pick<WatchDeps, 'changes' | 'identity' | 'check' | 'now'> = {}): Promise<{ settled: Settled[]; read: boolean; accountChanged?: boolean }> {
  const as = who(), settled: Settled[] = [];
  if (!writer(as)) return { settled, read: false };
  const moved = (): boolean => { const still = who(); return still?.riderId !== as.riderId || still.account !== as.account; };
  await changes.refresh();
  const media = [...new Set(changes.list(as).filter(c => !changes.flying(c) && provable(c, now())).map(c => c.media))];
  let read = true;
  for (let i = 0; i < media.length; i += BATCH) {
    if (moved()) return { settled, read: false, accountChanged: true }; // the next lookup would go out as someone else
    const r = await check(media.slice(i, i + BATCH), { identity: who, changes });
    if (r.accountChanged) return { settled, read: false, accountChanged: true };
    settled.push(...r.settled);
    if (!r.list) read = false;
  }
  return { settled, read };
}
