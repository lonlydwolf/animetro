// Home's side of your list: what you're riding (Watching and Rewatching), what's planned, and what's paused, each
// with the show's episodes, length and next airing, so Home can draw its cards and plan your evening.
import type { Airing, Media, MediaList, MediaListCollection } from '../integrations/anilist/types.js';
import { gql } from '../integrations/anilist/gql.js';

const M = 'id title{english romaji} episodes duration format status averageScore isAdult coverImage{large color} nextAiringEpisode{episode airingAt}';
/** A list entry as watchingLists() asks for it. */
export type WatchEntry = Pick<MediaList, 'status' | 'progress' | 'updatedAt'> & { media: Omit<Media, 'nextAiringEpisode'> & { nextAiringEpisode?: Airing | null } };
export interface WatchLists { riding: WatchEntry[]; planning: WatchEntry[]; paused: WatchEntry[] }

// Custom lists repeat entries: once each.
const once = (d: MediaListCollection<WatchEntry>): WatchEntry[] => [...new Map(d.lists.flatMap(l => l.entries).map(e => [e.media.id, e])).values()];

// Asked fresh every time: MAL-Sync and other apps update AniList while you watch. Paused: most recently paused first.
export async function watchingLists(riderId: number | undefined): Promise<WatchLists> {
  const d = await gql<Record<keyof WatchLists, MediaListCollection<WatchEntry>>>(`query($u:Int){
    riding: MediaListCollection(userId:$u,type:ANIME,status_in:[CURRENT,REPEATING]){ lists{ entries{ status progress media{ ${M} } } } }
    planning: MediaListCollection(userId:$u,type:ANIME,status:PLANNING){ lists{ entries{ progress media{ ${M} } } } }
    paused: MediaListCollection(userId:$u,type:ANIME,status:PAUSED,sort:UPDATED_TIME_DESC){ lists{ entries{ progress updatedAt media{ ${M} } } } }
  }`, { u: riderId }, { fresh: true });
  return { riding: once(d.riding), planning: once(d.planning), paused: once(d.paused).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)) };
}
