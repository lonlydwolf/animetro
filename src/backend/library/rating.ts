// Rapid rating's side of your list: the finished shows you never scored, and saving one score. A score is not a
// status or progress change, so it doesn't go through saveChecked(): the rating page sends scores one after
// another in the background and puts a show back in line if its save fails (src/frontend/rating/rate.ts).
import type { Media, MediaList, MediaListCollection, ScoreFormat } from '../integrations/anilist/types.js';
import { gql } from '../integrations/anilist/gql.js';

/** A finished show with no score yet. */
export type Unscored = Pick<MediaList, 'score' | 'updatedAt' | 'completedAt'> & { media: Media };
export interface Unrated<E extends Unscored = Unscored> { scoreFormat: ScoreFormat | null | undefined; shows: E[] }

// When you finished it: AniList's completion date, or (none recorded) when the entry last changed.
export const finishedOn = (e: Pick<Unscored, 'completedAt' | 'updatedAt'>): Date =>
  (e.completedAt?.year ? new Date(e.completedAt.year, (e.completedAt.month || 1) - 1, e.completedAt.day || 1) : new Date((e.updatedAt ?? 0) * 1000));

// Your Completed and Rewatching shows that have no score, most recently finished first, with your score format.
// Asked fresh: a score given elsewhere should take the show off the page. Custom lists repeat entries: once each.
export async function unscored<E extends Unscored = Unscored>(riderId: number): Promise<Unrated<E>> {
  const d = await gql<{ Viewer: { mediaListOptions?: { scoreFormat?: ScoreFormat | null } | null }; list: MediaListCollection<E> }>(`query($u:Int){ Viewer{ mediaListOptions{ scoreFormat } }
    list: MediaListCollection(userId:$u,type:ANIME,status_in:[COMPLETED,REPEATING]){ lists{ entries{ score updatedAt completedAt{year month day}
      media{ id title{english romaji} format seasonYear episodes averageScore genres isAdult coverImage{extraLarge large color} } } } } }`,
  { u: riderId }, { fresh: true });
  const shows = [...new Map(d.list.lists.flatMap(l => l.entries).map(e => [e.media.id, e])).values()]
    .filter(e => !e.score).sort((a, b) => finishedOn(b).getTime() - finishedOn(a).getTime()); // freshest memories first
  return { scoreFormat: d.Viewer.mediaListOptions?.scoreFormat, shows };
}

// Save one score (0 = no score on AniList).
const SCORE = 'mutation($id:Int,$s:Float){ SaveMediaListEntry(mediaId:$id,score:$s){ id score } }';
export const saveScore = (mediaId: number, score: number): Promise<unknown> =>
  gql<{ SaveMediaListEntry: { id: number; score: number } }>(SCORE, { id: mediaId, s: score });
