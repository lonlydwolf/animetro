// Welcome Back Carriage's rules: which shows get a recap, which episodes it covers, and what Kitsu says happened in
// them. No DOM and no storage, so it runs in plain Node (tests/backend/episodes/recap.test.mjs); the panel and the
// "Recaps on" setting are frontend/episodes/recap.ts.
import type { Media, MediaList } from '../integrations/anilist/types.js';
import { kitsuRange, type KitsuEpisode } from './kitsu.js';

export type RecapEntry = Pick<MediaList, 'status' | 'progress' | 'updatedAt'>;
/** What the panel reads of a show: its id (for Kitsu), episode counts and main cast. */
export type RecapMedia = Pick<Media, 'id' | 'idMal' | 'episodes' | 'status' | 'nextAiringEpisode' | 'characters'>;
export type RecapMode = 'open' | 'offer' | null;

// 'open': show the panel straight away; 'offer': a "Need a recap?" button; null: nothing to recap yet.
// optIn: whether the rider has Recaps on.
export function recapMode(entry: RecapEntry | null | undefined, optIn: boolean): RecapMode {
  if (!entry || !((entry.progress ?? 0) > 0)) return null;
  if (entry.status === 'PAUSED') return 'open';
  if (entry.status === 'CURRENT' || entry.status === 'REPEATING') return optIn ? 'open' : 'offer';
  return null;
}

// The episodes to recap: your last `n` watched ones, oldest first.
export const lastStops = (progress: number, n = 2): number[] => Array.from({ length: Math.min(n, progress) }, (_, i) => progress - Math.min(n, progress) + 1 + i);

// "3 months ago" from a unix timestamp in seconds.
export function ago(ts: number | null | undefined, now: number = Date.now()): string {
  if (!ts) return '';
  const days = Math.floor((now - ts * 1000) / 864e5);
  if (days < 1) return 'today';
  if (days < 2) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  if (days < 730) return `${Math.round(days / 30.4)} months ago`;
  return `${Math.round(days / 365)} years ago`;
}

// Kitsu episodes for the last stops and the next one, by number. Empty if Kitsu doesn't have the show.
export type FindKitsu = (m: Pick<Media, 'id' | 'idMal'>) => Promise<string | null>;
export async function stopsFromKitsu(media: RecapMedia, progress: number, findKitsu: FindKitsu): Promise<Map<number, KitsuEpisode>> {
  const kid = await findKitsu(media);
  if (!kid) return new Map();
  const from = Math.max(0, progress - 2);
  const { eps } = await kitsuRange(kid, from, 3);
  return new Map(eps.filter(e => e.number).map(e => [e.number!, e]));
}

// An episode's title on Kitsu, or ''.
export const epTitle = (e: KitsuEpisode | undefined): string => e?.titles?.['en_us'] || e?.titles?.['en'] || e?.canonicalTitle || '';
