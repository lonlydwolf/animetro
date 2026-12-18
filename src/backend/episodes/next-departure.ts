// Home's Next departure: one show to watch next. Of the shows you're watching that have an episode out you haven't
// seen, the one you watched most recently, since it's the easiest to pick back up. With a time budget, the most recent
// one whose next episode fits in it, by the planner's own rule (fitting()).
// Pure logic, no DOM and no network (tests/backend/episodes/next-departure.test.mjs).

import { fitting, remaining, type Riding, type Show } from './fit.js';

/** A list entry as Home has it: updatedAt is when AniList last saw it change (seconds), missing on older answers. */
export type Recent<M extends Show = Show> = Riding<M> & { updatedAt?: number | null };
export interface NextDeparture<E> {
  entry: E;
  /** the episode to watch: the one after your progress */
  episode: number;
  /** its length in minutes, only when AniList has one (never the planner's guess for a missing length) */
  minutes: number | null;
  /** the show's last episode, by the rule Ready to watch's "Last episode!" uses (remaining().last) */
  last: boolean;
}

// When it changed, or -1 when that's unknown: such entries go after every known one and, among themselves, keep their order.
const when = (e: Recent): number => (typeof e.updatedAt === 'number' && Number.isFinite(e.updatedAt) ? e.updatedAt : -1);

/**
 * riding: the shows you're watching, in the order to fall back on when two changed at the same moment (or when it's
 * unknown). budget: minutes you have, 0 for no limit.
 * null: no show has an episode out to watch, so there's no departure at all.
 * { pick: null }: some have, but no next episode fits in the budget.
 */
export function nextDeparture<E extends Recent>(riding: readonly E[], budget = 0): { pick: NextDeparture<E> | null } | null {
  const ready = riding.filter(e => remaining(e).left > 0);
  if (!ready.length) return null;
  const entry = ready
    .map((e, i) => ({ e, i }))
    .sort((a, b) => when(b.e) - when(a.e) || a.i - b.i)
    .map(x => x.e)
    .find(e => !budget || fitting(e.media, 1, budget) > 0);
  if (!entry) return { pick: null };
  return { pick: { entry, episode: (entry.progress || 0) + 1, minutes: entry.media.duration || null, last: remaining(entry).last } };
}
