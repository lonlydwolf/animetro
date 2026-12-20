// Words for AniList's values, and lengths of time as Animetro writes them. No DOM and no start-up, so plain Node can test it.
import type { MediaListStatus } from '../../backend/integrations/anilist/types.js';

export const STATUS: Readonly<Record<MediaListStatus, string>> = {
  CURRENT: 'Watching', PLANNING: 'Planning', COMPLETED: 'Completed',
  DROPPED: 'Dropped', PAUSED: 'Paused', REPEATING: 'Rewatching',
};
// A list status as words, or '' when AniList sent none.
export const statusLabel = (s: MediaListStatus | null | undefined): string => (s ? STATUS[s] : '');
export const FORMAT: Readonly<Partial<Record<string, string>>> = {
  TV: 'TV', TV_SHORT: 'TV short', MOVIE: 'Movie', SPECIAL: 'Special', OVA: 'OVA', ONA: 'ONA', MUSIC: 'Music video',
};

// A noun for a count, singular for exactly one: plural(1, 'episode') is "episode", plural(3, 'episode') "episodes".
// count() puts the number in front, as the page writes it: count(1200, 'stub') is "1,200 stubs".
export const plural = (n: number, one: string, many = `${one}s`): string => (n === 1 ? one : many);
export const count = (n: number, one: string, many?: string): string => `${n.toLocaleString()} ${plural(n, one, many)}`;

export const minutes = (min: number | null | undefined): string => {
  if (!min) return '0m';
  const d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60), m = Math.round(min % 60);
  return [d && `${d}d`, h && `${h}h`, !d && m && `${m}m`].filter(Boolean).join(' ');
};

export function countdown(sec: number): string {
  if (sec <= 0) return 'now';
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}
