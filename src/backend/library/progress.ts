// What each list action writes: the change a screen hands to saveChecked() when you log an episode, set your
// progress, mark a show completed or pick a status. Home, My pass and the anime page share these, so a rule changes
// in one place. The actions differ on purpose, and the differences are the point of naming them:
//   +1 and "Watched up to here" set an episode, start a Planning show, and complete only at the known final count;
//   Mark completed (Home) keeps the progress you have; picking Completed (anime page) jumps to the final episode.
//   Neither ever lowers your progress: AniList's total can be out of date, so an episode past it may well be real.
// Pure functions, with no DOM, storage or network (tests/backend/library/progress.test.mjs).
import type { MediaList, MediaListStatus } from '../integrations/anilist/types.js';
import { finalCount, type Counted } from '../integrations/anilist/media.js';
import type { Item } from './checked-save.js';

export type Change = Item['change'];
// A change that sets an episode (+1, Watched up to here, Mark completed): the screen shows its progress afterwards.
export type Progressed = Change & { progress: number };
// The entry the screen shows (undefined: not on your list).
type Seen = Pick<MediaList, 'status' | 'progress'> | null | undefined;
type Show = Counted | null | undefined;

// Logging this episode completes the show only when the final count is known (finalCount()) and you've reached it.
// (Episodes aired so far is not the end, and neither is a total the show has aired past: catching up with an airing
// show must not mark it Completed.)
export const finishes = (progress: number, m: Show): boolean => progress >= (finalCount(m) ?? Infinity);

// The episode a +1 logs: the next one, or null (save nothing) past a known final count.
export const logged = (progress: number, m: Show): number | null => (progress + 1 > (finalCount(m) ?? Infinity) ? null : progress + 1);

// You've watched up to `progress` ("Watched up to here", and every +1): Completed at the known final count; a show
// on Planning, or not on your list yet, starts (Watching); any other status stays (Paused stays Paused, Rewatching
// stays Rewatching until its last episode).
export function watchedUpTo(seen: Seen, m: Show, progress: number): Progressed {
  if (finishes(progress, m)) return { progress, status: 'COMPLETED' };
  return !seen || seen.status === 'PLANNING' ? { progress, status: 'CURRENT' } : { progress };
}

// +1: the next episode, or null (save nothing) when that would pass the known final count.
export function nextEpisode(seen: Seen, m: Show): Progressed | null {
  const progress = logged(seen?.progress ?? 0, m);
  return progress == null ? null : watchedUpTo(seen, m, progress);
}

// Mark completed (Home): Completed, with the episodes you've logged.
export const markCompleted = (seen: Seen): Progressed => ({ progress: seen?.progress ?? 0, status: 'COMPLETED' });

// Picking a status (the anime page's list): Completed with a known final count also sets progress to it; anything else
// leaves progress out. A progress past AniList's total, out of date or not, goes along with Completed as it is, though:
// AniList's documents don't say what it does with one left out, and if it fills in its total (as the tests' stand-in
// does), that would take back the episodes after it.
export function chooseStatus(seen: Seen, m: Show, status: MediaListStatus): Change {
  if (status !== 'COMPLETED') return { status };
  const final = finalCount(m), progress = seen?.progress ?? 0;
  if (progress > (m?.episodes || Infinity)) return { status, progress };
  return final ? { status, progress: final } : { status };
}
