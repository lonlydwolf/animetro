// What each list action writes: the change a screen hands to saveChecked() when you log an episode, set your
// progress, mark a show completed or pick a status. Home, My pass and the anime page share these, so a rule changes
// in one place. The actions differ on purpose, and the differences are the point of naming them:
//   +1 and "Watched up to here" set an episode, start a Planning show, and complete only at the known final count;
//   Mark completed (Home) keeps the progress you have; picking Completed (anime page) jumps to the final episode.
// Pure functions, with no DOM, storage or network (tests/backend/library/progress.test.mjs).
import type { Media, MediaList, MediaListStatus } from '../../anilist.js';
import type { Item } from './checked-save.js';

export type Change = Item['change'];
// A change that sets an episode (+1, Watched up to here, Mark completed): the screen shows its progress afterwards.
export type Progressed = Change & { progress: number };
// The entry the screen shows (undefined: not on your list).
type Seen = Pick<MediaList, 'status' | 'progress'> | null | undefined;
type Show = Pick<Media, 'episodes'> | null | undefined;

// Logging this episode completes the show only when AniList knows the final count and you've reached it.
// (Episodes aired so far is not the end: catching up with an airing show must not mark it Completed.)
export const finishes = (progress: number, m: Show): boolean => !!m?.episodes && progress >= m.episodes;

// The progress a Home action saves. +1 is the next episode, or null (save nothing) past a known final count;
// Mark completed keeps what you've watched, brought down to the final count if a list somehow went past it.
export const logged = (progress: number, m: Show, complete = false): number | null => {
  const total = m?.episodes || Infinity;
  return complete ? Math.min(progress, total) : progress + 1 > total ? null : progress + 1;
};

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

// Mark completed (Home): Completed, keeping the episodes you've logged, brought down to the final count if past it.
export const markCompleted = (seen: Seen, m: Show): Progressed =>
  ({ progress: Math.min(seen?.progress ?? 0, m?.episodes || Infinity), status: 'COMPLETED' });

// Picking a status (the anime page's list): Completed with a known final count also sets progress to it;
// anything else leaves progress as it is.
export const chooseStatus = (status: MediaListStatus, m: Show): Change =>
  (status === 'COMPLETED' && m?.episodes ? { status, progress: m.episodes } : { status });
