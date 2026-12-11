// What a backup would change on Simkl: your AniList list against your Simkl library. Pure rules (no DOM, no network),
// so this runs in plain Node. Simkl takes AniList IDs and plain episode numbers for anime, so no title matching is needed.
import type { Media, MediaList } from '../integrations/anilist/types.js';

// A row of /sync/all-items/anime.
export interface SimklIds { simkl?: number; anilist?: number | string; mal?: number | string }
export interface LibraryRow { status?: string; watched_episodes_count?: number; user_rating?: number | null; anime?: { ids?: SimklIds }; show?: { ids?: SimklIds } }

export type SimklStatus = 'watching' | 'plantowatch' | 'completed' | 'hold' | 'dropped';
const STATUS: Readonly<Record<string, SimklStatus>> = { CURRENT: 'watching', PLANNING: 'plantowatch', COMPLETED: 'completed', REPEATING: 'completed', PAUSED: 'hold', DROPPED: 'dropped' };
export const SIMKL_LABEL: Readonly<Record<SimklStatus, string>> = { watching: 'Watching', plantowatch: 'Plan to watch', completed: 'Completed', hold: 'On hold', dropped: 'Dropped' };
const range = (a: number, b: number): number[] => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);

// entries: AniList list entries ({ status, progress, score (0-10), media: { id, idMal, episodes, title } }).
// library: Simkl's /sync/all-items/anime rows. Returns the writes to send plus a readable list of changes.
type Ids = { anilist: number; mal?: number };
export type SyncEntry = Pick<MediaList, 'status' | 'progress' | 'score'> & { media: Pick<Media, 'id' | 'idMal' | 'episodes' | 'title'> };
export interface Change { media: SyncEntry['media']; from: string | undefined; to: SimklStatus; eps: number; simkl: number | undefined; rating?: number }
export interface SyncPlan {
  history: { ids: Ids; status: SimklStatus; episodes?: { number: number }[] }[];
  list: { ids: Ids; to: SimklStatus }[];
  ratings: { ids: Ids; rating: number }[];
  changes: Change[];
  episodes: number;
}
export function plan(entries: SyncEntry[], library: LibraryRow[]): SyncPlan {
  const byAniList = new Map<number, LibraryRow>(), byMal = new Map<number, LibraryRow>();
  for (const row of library) {
    const ids = (row.anime || row.show || {}).ids || {};
    if (ids.anilist) byAniList.set(+ids.anilist, row);
    if (ids.mal) byMal.set(+ids.mal, row);
  }
  const out: SyncPlan = { history: [], list: [], ratings: [], changes: [], episodes: 0 };
  for (const e of entries) {
    const m = e.media, to = STATUS[e.status ?? ''];
    if (!to) continue;
    const row = byAniList.get(m.id) || (m.idMal ? byMal.get(m.idMal) : undefined);
    const ids: Ids = { anilist: m.id, ...(m.idMal ? { mal: m.idMal } : {}) };
    const from = row?.status, had = row?.watched_episodes_count || 0;
    const change: Change = { media: m, from, to, eps: 0, simkl: (row?.anime || row?.show)?.ids?.simkl };
    if (to === 'completed') {
      // a whole-show "completed" marks every episode watched in one go
      if (from !== 'completed') { out.history.push({ ids, status: 'completed' }); change.eps = Math.max(0, (m.episodes || e.progress || 0) - had); }
    } else if (e.progress != null && e.progress > had) {
      out.history.push({ ids, status: to, episodes: range(had + 1, e.progress).map(number => ({ number })) });
      change.eps = e.progress - had;
    } else if (from !== to) {
      out.list.push({ ids, to });
    }
    const rating = Math.round(e.score || 0);
    if (rating >= 1 && rating <= 10 && row?.user_rating !== rating) { out.ratings.push({ ids, rating }); change.rating = rating; }
    if (from !== to || change.eps || change.rating) {
      out.changes.push(change);
      out.episodes += change.eps;
    }
  }
  return out;
}

// The requests a plan takes, in the order they're sent: up to 50 shows each.
const BATCH = 50;
export type SimklRequest = [path: string, body: { anime: unknown[] }];
export function requests(p: Pick<SyncPlan, 'history' | 'list' | 'ratings'>): SimklRequest[] {
  const batches = (path: string, items: unknown[]) => Array.from({ length: Math.ceil(items.length / BATCH) }, (_, i): SimklRequest => [path, { anime: items.slice(i * BATCH, (i + 1) * BATCH) }]);
  return [...batches('/sync/history', p.history), ...batches('/sync/add-to-list', p.list), ...batches('/sync/ratings', p.ratings)];
}
