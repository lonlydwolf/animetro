// What a screen shows about the list changes AniList never confirmed (unconfirmed.ts): which ones are open for the
// signed-in account right now, and when to look at them again. Nothing here asks AniList anything or changes your list:
// screens ask with checkList() and checkUnconfirmed(), and the one automatic check is reconcile.ts's.
import { identity } from '../account/index.js';
import { changes as kept, storedElsewhere, type Changes } from './unconfirmed.js';
import { checkableFrom, provable, SETTLE, type Field, type Unconfirmed } from './unconfirmed-rules.js';
import type { Timer, WatchDeps } from './reconcile.js';

// open: its request is over and AniList never said; a read can find out. early: its answer never came and this browser
// can't see its request end (its page closed): a read says nothing certain before checkableFrom(). sending: still on its
// way, so there is nothing to tell the rider yet.
export type Stage = 'open' | 'early' | 'sending';
export interface Pending { change: Unconfirmed; stage: Stage }
type Deps = Pick<WatchDeps, 'changes' | 'identity' | 'now'>;

const stageOf = (changes: Changes, c: Unconfirmed, now: number): Stage => (changes.flying(c) ? 'sending' : provable(c, now) ? 'open' : 'early');
/** The signed-in account's unconfirmed changes, oldest first; none unless it is signed in with a login (changes.list()). */
export function pendingChanges({ changes = kept, identity: who = identity, now = Date.now }: Deps = {}): Pending[] {
  const t = now();
  return changes.list(who()).map(change => ({ change, stage: stageOf(changes, change, t) }));
}
/** The fields of an entry that show pages and cards change: what they say about a show is never about its score. */
export const ENTRY: readonly Field[] = ['status', 'progress'];
/** Whether a change set a show's status or progress (and not only its score). */
export const setsEntry = (c: Pick<Unconfirmed, 'sent'>): boolean => ENTRY.some(k => c.sent[k] != null);
/** By show, its latest change of status or progress that AniList never confirmed and a read can find out about. */
export const openChanges = (deps?: Deps): Map<number, Unconfirmed> =>
  new Map(pendingChanges(deps).filter(p => p.stage === 'open' && setsEntry(p.change)).map(p => [p.change.media, p.change]));

const timeouts: Timer = { set: (fn, ms) => setTimeout(fn, ms), clear: t => clearTimeout(t as ReturnType<typeof setTimeout>) };
/**
 * Calls `fn` whenever pendingChanges() may have changed: a change added or settled here or in another tab, one whose
 * page closed, one that can now be checked or was forgotten after its 7 days. While another tab has a save on its way
 * it looks every SETTLE whether that tab is still there (its closing tells nobody), which asks the browser, not AniList.
 */
export function watchPending(fn: () => void, { changes = kept, identity: who = identity, now = Date.now, timer = timeouts, listen = storedElsewhere }: Deps & Pick<WatchDeps, 'timer' | 'listen'> = {}): () => void {
  let stopped = false, looking = false, again = false, waiting: unknown;
  const look = async (): Promise<void> => {
    if (looking) { again = true; return; }
    looking = true;
    do {
      again = false;
      await changes.refresh();
    } while (again); // set by a call that came during the wait
    looking = false;
    if (stopped) return;
    fn();
    if (waiting !== undefined) timer.clear(waiting);
    const t = now(), next = Math.min(...pendingChanges({ changes, identity: who, now }).map(({ change: c, stage }) =>
      Math.min(c.until, stage === 'early' ? checkableFrom(c) : stage === 'sending' && changes.flying(c) === 'elsewhere' ? t + SETTLE : Infinity)));
    waiting = next === Infinity ? undefined : timer.set(() => { waiting = undefined; void look(); }, Math.max(0, next - t));
  };
  const off = [changes.on({ changed: () => void look() }), listen(() => void look())];
  void look();
  return () => { stopped = true; if (waiting !== undefined) timer.clear(waiting); for (const f of off) f(); };
}
