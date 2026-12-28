// Episode list for the anime page. AniList knows how many episodes there are, when the next ones air and
// (sometimes) Crunchyroll links; Kitsu (kitsu.ts) has a title, air date, length, picture and summary for nearly every
// episode. rows() merges them. Pure logic (no DOM, no network), so it runs in plain Node
// (tests/backend/episodes/rows.test.mjs).
import type { AiringEpisode, Media, StreamingEpisode } from '../integrations/anilist/types.js';
import { episodesKnown, finalCount } from '../integrations/anilist/media.js';
import type { KitsuEpisode } from './kitsu.js';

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

// How many episodes the list should have: the final count if it's known (finalCount()), else everything aired or
// scheduled on AniList. Kitsu's count only when AniList has neither: it keeps empty placeholders for episodes far ahead.
export function episodeTotal(m: Pick<Media, 'status' | 'episodes' | 'airingSchedule' | 'nextAiringEpisode'>, kitsuCount = 0): number {
  const final = finalCount(m);
  if (final) return final;
  const scheduled = Math.max(0, ...(m.airingSchedule?.nodes || []).map(a => a?.episode ?? 0));
  return Math.max(scheduled, episodesKnown(m)) || kitsuCount;
}
