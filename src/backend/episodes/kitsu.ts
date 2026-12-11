// Kitsu (no key, CORS open) has a title, air date, length, picture and summary for nearly every episode. These ask it;
// rows.ts merges the answers with AniList's, and recap.ts reads your last stops from them.
import type { Media } from '../integrations/anilist/types.js';

const KITSU = 'https://kitsu.io/api/edge';

// Kitsu's episode attributes (JSON:API), as far as rows() reads them.
export interface KitsuEpisode {
  number?: number | null;
  canonicalTitle?: string | null;
  titles?: Record<string, string | null | undefined> | null;
  airdate?: string | null;
  length?: number | null;
  thumbnail?: { original?: string | null } | null;
  description?: string | null;
}
interface KitsuMappings { included?: { id: string; type: string }[] }
interface KitsuEpisodes { meta?: { count?: number }; data: { attributes: KitsuEpisode }[] }
export const PAGE = 100; // episodes per range; Kitsu serves 20 a request, so a range is 5 parallel requests
const FIELDS = 'number,canonicalTitle,titles,airdate,length,thumbnail,description';

const json = <T>(url: string): Promise<T> => fetch(url, { headers: { Accept: 'application/vnd.api+json' } }).then(r => (r.ok ? r.json() as Promise<T> : Promise.reject(new Error(`Kitsu ${r.status}`))));

// Kitsu's id for an AniList show, through its id mappings (AniList first, then MyAnimeList). null if Kitsu doesn't have it.
export async function kitsuId(m: Pick<Media, 'id' | 'idMal'>): Promise<string | null> {
  for (const [site, id] of [['anilist/anime', m.id], ['myanimelist/anime', m.idMal]] as const) {
    if (!id) continue;
    const d = await json<KitsuMappings>(`${KITSU}/mappings?filter[externalSite]=${site}&filter[externalId]=${id}&include=item&fields[anime]=id`);
    const hit = d.included?.find(i => i.type === 'anime');
    if (hit) return hit.id;
  }
  return null;
}

// Up to `n` episodes from position `from` (n <= PAGE), plus how many Kitsu has in total.
export async function kitsuRange(kid: string, from: number, n: number = PAGE): Promise<{ count: number; eps: KitsuEpisode[] }> {
  const pages = await Promise.all(Array.from({ length: Math.ceil(Math.min(n || PAGE, PAGE) / 20) }, (_, i) =>
    json<KitsuEpisodes>(`${KITSU}/anime/${encodeURIComponent(kid)}/episodes?page[limit]=20&page[offset]=${from + i * 20}&sort=number&fields[episodes]=${FIELDS}`)));
  return { count: pages[0]?.meta?.count || 0, eps: pages.flatMap(p => p.data.map(e => e.attributes)) };
}
