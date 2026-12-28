// "Got some time?": fills a time budget with episodes you can actually watch now.
// Pure logic, no DOM and no network (tests/backend/episodes/fit.test.mjs). What a list action saves is backend/library/progress.ts.

import type { Media } from '../integrations/anilist/types.js';
import { finalCount } from '../integrations/anilist/media.js';
import { airedCount } from './rows.js';

export type Show = Pick<Media, 'id' | 'episodes' | 'duration' | 'format' | 'status' | 'nextAiringEpisode' | 'averageScore'>;
/** A list entry as Home and the planner read it: progress and the show. */
export interface Riding<M extends Show = Show> { progress?: number | null; media: M }

// A show's episode length: AniList's, or, when it has none, 100 minutes for a movie and 24 for anything else. A plan
// that counts one of those guesses says so (Pick_.estimated).
export const epMinutes = (m: Pick<Media, 'duration' | 'format'>): number => m.duration || (m.format === 'MOVIE' ? 100 : 24);
const guessed = (m: Pick<Media, 'duration'>): boolean => !m.duration;

// How many of the next `left` episodes fit in `time` minutes: as many whole episodes as fit, and a movie whole or not
// at all. The one rule for "does it fit": the planner below and Home's Next departure both ask it.
export const fitting = (m: Pick<Media, 'duration' | 'format'>, left: number, time: number): number =>
  (m.format === 'MOVIE' ? (epMinutes(m) <= time ? 1 : 0) : Math.min(left, Math.floor(time / epMinutes(m))));

// What's left of a show you're watching: episodes out but unwatched, and whether watching them all finishes it.
// airedCount() decides what is out. When it can't tell (airing with no schedule on AniList), out is null and nothing
// counts as ready: the show is neither "all watched" nor "every episode ready", and logging stays open up to the final
// count, and reaching that ends the show. The final count is finalCount(): not a total the show has aired past. `length`
// is one episode's minutes (epMinutes()), and `estimated` says `minutes` rests on its guess: AniList has no length and
// something is left.
export interface Remaining { out: number | null; left: number; airing: boolean; unknown: boolean; last: boolean; more: boolean; minutes: number; length: number; estimated: boolean }
export function remaining(e: Riding): Remaining {
  const m = e.media, p = e.progress || 0, total = finalCount(m);
  let aired: number | null = airedCount(m);
  if (aired == null && total && p >= total) aired = Infinity;
  const unknown = aired == null, airing = aired !== Infinity;
  const out = aired == null ? null : Math.min(aired, total ?? (airing ? Infinity : m.format === 'MOVIE' ? 1 : 0));
  const left = out == null ? 0 : Math.max(0, out - p);
  return {
    out, left, airing, unknown,
    // "last" = one episode left of a finished show that has more than one episode (a movie is just one sitting)
    last: !airing && left === 1 && out != null && out > 1,
    // +1 makes sense: an episode is known to be out, or might be (schedule unknown, final count not reached)
    more: left > 0 || unknown,
    minutes: left * epMinutes(m),
    length: epMinutes(m),
    estimated: left > 0 && guessed(m),
  };
}

// riding: list entries you're watching; planning: entries on your Planning list (each { progress, media }).
// Order: shows closest to the finish line first (finishing feels good), then the best-rated new starts.
// Each pick takes as many consecutive episodes as still fit; a movie fits whole or not at all. A pick's minutes are
// `estimated` when AniList has no length for the show; `estimated` on the plan counts those picks, so `used` is then
// an estimate too.
export interface Pick_<M> { media: M; from: number; to: number; eps: number; minutes: number; finishes: boolean; fresh: boolean; estimated: boolean }
export function fit<M extends Show>(minutes: number, riding: Riding<M>[], planning: Riding<M>[], { maxNew = 2 }: { maxNew?: number } = {}): { picks: Pick_<M>[]; used: number; estimated: number } {
  const cand = (e: Riding<M>) => ({ media: e.media, from: (e.progress || 0) + 1, ...remaining(e) });
  const now = riding.map(cand).filter(c => c.left > 0).sort((a, b) => a.minutes - b.minutes);
  const next = planning.map(cand).filter(c => c.left > 0).sort((a, b) => (b.media.averageScore || 0) - (a.media.averageScore || 0));
  let time = minutes, started = 0;
  const picks: Pick_<M>[] = [];
  for (const c of [...now, ...next]) {
    const fresh = !riding.some(e => e.media.id === c.media.id);
    if (fresh && started >= maxNew) continue; // don't scatter a flight across ten new shows
    const len = epMinutes(c.media), n = fitting(c.media, c.left, time);
    if (!n) continue;
    picks.push({ media: c.media, from: c.from, to: c.from + n - 1, eps: n, minutes: n * len, finishes: n === c.left && !c.airing, fresh, estimated: guessed(c.media) });
    time -= n * len;
    if (fresh) started++;
    if (time < 10) break;
  }
  return { picks, used: minutes - time, estimated: picks.filter(p => p.estimated).length };
}
