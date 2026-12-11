// What you've done with the shows you started: finished, rewatching, dropped, paused or still watching, with when
// it last changed. The anime page's "Will you finish it?" (odds.ts) works from this.
import type { Media, MediaListCollection } from '../integrations/anilist/types.js';
import { gql } from '../integrations/anilist/gql.js';
import type { Past } from './odds.js';

/** One show you started, as listHistory() asks for it. */
export type Started = Past & { media: Pick<Media, 'id'> };

// Each show once (custom lists repeat entries).
export async function listHistory(riderId: number): Promise<Started[]> {
  const d = await gql<{ MediaListCollection: MediaListCollection<Started> }>(`query($u:Int){ MediaListCollection(userId:$u,type:ANIME,status_in:[COMPLETED,REPEATING,DROPPED,PAUSED,CURRENT]){
    lists{ entries{ status updatedAt media{ id episodes format genres status nextAiringEpisode{ episode } } } } } }`, { u: riderId });
  return [...new Map(d.MediaListCollection.lists.flatMap(l => l.entries).map(e => [e.media.id, e])).values()];
}
