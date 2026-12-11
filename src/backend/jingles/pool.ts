// The quiz's shows, from the rider's AniList list.
import type { MediaList, MediaListCollection } from '../integrations/anilist/types.js';
import { gql } from '../integrations/anilist/gql.js';
import { quizPool, type QuizShow } from './quiz.js';

/** Every show the rider has started or finished, for the quiz; 18+ shows only when `adult` is on. */
export async function quizShows(riderId: number, { adult }: { adult: () => boolean }): Promise<QuizShow[]> {
  const d = await gql<{ MediaListCollection: MediaListCollection<Pick<MediaList, 'status' | 'media'>> }>(`query($u:Int){ MediaListCollection(userId:$u,type:ANIME,status_not:PLANNING){ lists{ entries{ status media{ id isAdult title{english romaji} coverImage{large color} } } } } }`, { u: riderId });
  return quizPool(d.MediaListCollection.lists.flatMap(l => l.entries), adult());
}
