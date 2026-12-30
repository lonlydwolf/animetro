// What the Ticket stubs page asks AniList for: your completed and rewatching shows with your score format, as stubs
// (the rules are stubs.ts). Nothing is stored.
import type { MediaList, MediaListCollection, ScoreFormat } from '../integrations/anilist/types.js';
import { gql } from '../integrations/anilist/gql.js';
import { stubs, type NumberedStub } from './stubs.js';

const Q = `query($u:Int){ User(id:$u){ mediaListOptions{ scoreFormat } }
  list: MediaListCollection(userId:$u,type:ANIME,status_in:[COMPLETED,REPEATING]){ lists{ entries{
    status score repeat progress updatedAt startedAt{year month day} completedAt{year month day}
    media{ id title{english romaji} format status episodes duration isAdult nextAiringEpisode{episode} coverImage{large color} } } } } }`;

/** The rider's ticket stubs, numbered in the order they finished (18+ shows count toward the numbers either way,
 * and are left out unless `adult` is on). */
export async function ticketStubs(riderId: number, { adult }: { adult: () => boolean }): Promise<NumberedStub[]> {
  const d = await gql<{ User: { mediaListOptions?: { scoreFormat?: ScoreFormat | null } | null }; list: MediaListCollection<MediaList> }>(Q, { u: riderId });
  return stubs(d.list.lists.flatMap(l => l.entries), { format: d.User.mediaListOptions?.scoreFormat, adult: adult() });
}
