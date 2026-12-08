// Episode list for the anime page. AniList knows how many episodes there are, when the next ones air and
// (sometimes) Crunchyroll links; Kitsu (no key, CORS open) has a title, air date, length, picture and summary
// for nearly every episode. rows() merges them and has no DOM or network, so tests/episodes.test.mjs runs it.
import type { AiringEpisode, Media, StreamingEpisode } from './anilist.js';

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

const day = (s: string | null | undefined): Date | null => (s ? new Date(`${s}T12:00:00`) : null); // Kitsu dates are plain days; noon keeps them on the same day everywhere

// One row per episode, 1..total.
//   total: how many episodes to list; kitsu: Kitsu episode attributes; streams: AniList streamingEpisodes;
//   schedule: AniList airingSchedule nodes ({ episode, airingAt }); aired: airedCount() of the show.
export interface EpisodeRow {
  n: number; title: string; native: string; at: number | null; upcoming: boolean; unknown: boolean;
  length: number | null; thumb: string | null; summary: string; watch: { url: string | null | undefined; site: string | null | undefined } | null;
}
export interface RowsInput {
  total: number; kitsu?: KitsuEpisode[]; streams?: StreamingEpisode[]; schedule?: Pick<AiringEpisode, 'episode' | 'airingAt'>[];
  aired?: number | null; now?: number;
}
export function rows({ total, kitsu = [], streams = [], schedule = [], aired = Infinity, now = Date.now() }: RowsInput): EpisodeRow[] {
  const k = new Map(kitsu.filter(e => e.number).map(e => [e.number!, e]));
  const s = new Map<number, StreamingEpisode>();
  for (const st of streams) {
    const n = Number(st.title?.match(/^Episode (\d+)/i)?.[1]);
    if (n && !s.has(n)) s.set(n, st);
  }
  const air = new Map(schedule.map(a => [a.episode, a.airingAt]));
  return Array.from({ length: total }, (_, i) => {
    const n = i + 1, e = k.get(n), st = s.get(n);
    const t = e?.titles || {};
    const airs = air.get(n);
    const at = airs ? airs * 1000 : day(e?.airdate)?.getTime() || null;
    // not out yet: can't be marked watched. With the aired count unknown, only a past air date proves it's out.
    const upcoming = (aired == null ? !at : n > aired) || (!!at && at > now);
    return {
      n,
      title: t['en_us'] || t['en'] || e?.canonicalTitle || st?.title?.replace(/^Episode \d+\s*[-:]\s*/i, '') || '',
      native: t['ja_jp'] || '',
      at, upcoming, unknown: aired == null && !at,
      length: e?.length || null,
      thumb: e?.thumbnail?.original || st?.thumbnail || null,
      summary: e?.description || '',
      watch: st ? { url: st.url, site: st.site } : null,
    };
  });
}

// How many episodes have aired, from AniList: none before release, everything before the next airing episode while
// it's airing, no limit once it's finished. null = unknown: airing (or on hiatus) with no schedule on AniList.
export const airedCount = (m: Pick<Media, 'status' | 'nextAiringEpisode'>): number | null => (m.status === 'NOT_YET_RELEASED' ? 0 : m.nextAiringEpisode ? m.nextAiringEpisode.episode - 1
  : m.status === 'RELEASING' || m.status === 'HIATUS' ? null : Infinity);

// Where an episode stands for you, from your progress.
export type EpState = 'watched' | 'upcoming' | 'next' | '';
export const epState = (r: Pick<EpisodeRow, 'n' | 'upcoming'>, progress: number): EpState => (r.n <= progress ? 'watched' : r.upcoming ? 'upcoming' : r.n === progress + 1 ? 'next' : '');

// How many episodes the list should have: the final count if AniList knows it, else everything aired or scheduled
// on AniList. Kitsu's count only when AniList has neither: it keeps empty placeholders for episodes far ahead.
export function episodeTotal(m: Pick<Media, 'episodes' | 'airingSchedule' | 'nextAiringEpisode'>, kitsuCount = 0): number {
  if (m.episodes) return m.episodes;
  const scheduled = Math.max(0, ...(m.airingSchedule?.nodes || []).map(a => a?.episode ?? 0));
  return Math.max(scheduled, m.nextAiringEpisode ? m.nextAiringEpisode.episode - 1 : 0) || kitsuCount;
}
