// What the departures board asks AniList for: every episode airing between two moments.
import type { Airing, Media } from '../integrations/anilist/types.js';
import { gql } from '../integrations/anilist/gql.js';

/** An episode airing, with the show fields the board reads. */
export type Departure = Pick<Airing, 'episode' | 'airingAt'> & { media: Media };

/** Episodes airing after `from` and before `to` (unix seconds), soonest first; 18+ shows only when `adult` is on. */
export async function departures({ from, to }: { from: number; to: number }, { adult }: { adult: () => boolean }): Promise<Departure[]> {
  // A day has ~30-60 airings; fetch both pages in one request.
  const page = (n: number) => `p${n}: Page(page:${n},perPage:50){ pageInfo{hasNextPage} airingSchedules(airingAt_greater:$from,airingAt_lesser:$to,sort:TIME){
    episode airingAt media{ id isAdult popularity status episodes nextAiringEpisode{episode} format title{english romaji} coverImage{medium} } } }`;
  type Day = Record<'p1' | 'p2', { airingSchedules: Departure[] }>;
  const d = await gql<Day>(`query($from:Int,$to:Int){ ${page(1)} ${page(2)} }`, { from, to });
  return [...d.p1.airingSchedules, ...d.p2.airingSchedules].filter(a => !a.media.isAdult || adult());
}
