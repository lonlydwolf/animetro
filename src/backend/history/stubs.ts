// Ticket stubs: every show you've completed as a collectible stub, numbered in the order you finished them and
// grouped by the year you arrived. Everything comes from your AniList list entries (COMPLETED and REPEATING);
// nothing is stored. Pure logic (no DOM, no network), so it runs in plain Node (tests/backend/history/stubs.test.mjs).
import type { FuzzyDate, Media, MediaList, ScoreFormat } from '../integrations/anilist/types.js';
import { finalCount, type Counted } from '../integrations/anilist/media.js';
import { scale } from '../library/scale.js'; // the file, not the feature's index.js, which loads the login's start-up

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FACE_WORDS = ["Didn't like it", 'It was okay', 'Liked it'];

// AniList's fuzzy dates can lack the day, the month, or everything. Returns { y, m, d, text } with m and d null
// when unknown ("12 Mar 2024", "Mar 2024", "2024"), or null without a year. Out-of-range parts count as unknown.
export interface Day { y: number; m: number | null; d: number | null; text: string }
const int = (n: unknown): n is number => Number.isInteger(n);
export function fuzzyDate(date: FuzzyDate | null | undefined): Day | null {
  const y = int(date?.year) && date.year > 0 ? date.year : null;
  if (!y || !date) return null;
  const m = int(date.month) && date.month >= 1 && date.month <= 12 ? date.month : null;
  const d = m && int(date.day) && date.day >= 1 && date.day <= 31 ? date.day : null;
  return { y, m, d, text: [d, m && MONTHS[m - 1], y].filter(Boolean).join(' ') };
}

// Whole days from boarding to arrival, counting both (same day = 1), when both dates are exact.
export function journeyDays(from: Day | null | undefined, to: Day | null | undefined): number | null {
  if (!from?.d || !to?.d || !from.m || !to.m) return null; // a day is only known with its month
  const days = Math.round((Date.UTC(to.y, to.m - 1, to.d) - Date.UTC(from.y, from.m - 1, from.d)) / 86_400_000) + 1;
  return days >= 1 ? days : null;
}

// What you logged counts even past AniList's total, and a total the show has aired past doesn't count.
const ridden = (media: Counted | null | undefined, progress?: number | null): number | null => Math.max(finalCount(media) ?? 0, progress || 0) || null;

// Where the ride starts and ends. A movie or a one-episode show has no "episode 1 to 1": it runs from the
// opening to the end credits.
type Show = Counted & Pick<Media, 'format' | 'duration'>;
export interface Route { origin: string; terminus: string; stops: number | null; single: boolean }
export function route(media: Show | null | undefined, progress?: number | null): Route {
  const n = ridden(media, progress);
  if (n === 1 || (media?.format === 'MOVIE' && !(n != null && n > 1))) return { origin: 'Opening', terminus: 'End credits', stops: 1, single: true };
  if (media?.format === 'MOVIE') return { origin: 'Part 1', terminus: `Part ${n}`, stops: n, single: false };
  return { origin: 'Ep 1', terminus: n ? `Ep ${n}` : 'Last stop', stops: n, single: false };
}

// Episodes × episode length. Without a length on AniList it guesses like the history page (24 minutes, 100 for a
// movie) and says so; without an episode count there's nothing to multiply.
export function rideTime(media: Show | null | undefined, progress?: number | null): { minutes: number | null; estimated: boolean } {
  const n = ridden(media, progress) || (media?.format === 'MOVIE' ? 1 : null);
  if (!n) return { minutes: null, estimated: false };
  const len = media?.duration || (media?.format === 'MOVIE' ? 100 : 24);
  return { minutes: n * len, estimated: !media?.duration };
}

// A score in the rider's own AniList format. 0 means not scored (null).
// { text, out, label }: text is what's printed ("8.5", "★★★★☆", "🙂"), out the scale after it ("/10"), label for
// screen readers.
export interface ScoreText { text: string; out: string; label: string }
export function scoreText(score: number | null | undefined, format: ScoreFormat | null | undefined): ScoreText | null {
  if (!(score != null && score > 0)) return null;
  if (format === 'POINT_5') {
    const n = Math.min(5, Math.max(1, Math.round(score)));
    return { text: '★'.repeat(n) + '☆'.repeat(5 - n), out: '', label: `${n} out of 5 stars` };
  }
  if (format === 'POINT_3') {
    const n = Math.min(3, Math.max(1, Math.round(score)));
    return { text: scale('POINT_3')[n - 1]?.label ?? '', out: '', label: FACE_WORDS[n - 1] ?? '' };
  }
  if (format === 'POINT_100') return { text: String(Math.round(score)), out: '/100', label: `${Math.round(score)} out of 100` };
  const v = format === 'POINT_10_DECIMAL' ? String(Math.round(score * 10) / 10) : String(Math.round(score));
  return { text: v, out: '/10', label: `${v} out of 10` };
}

// AniList answers the score format for every public profile; should it ever be missing, read it off the scores.
export const guessFormat = (scores: number[]): ScoreFormat => (scores.some(s => s > 10) ? 'POINT_100' : scores.some(s => s % 1) ? 'POINT_10_DECIMAL' : 'POINT_10');

// Oldest arrival first. Shows without a finish date go first: on AniList those are mostly shows from before you
// logged dates (imported lists), and it keeps the newest show's number equal to the number of shows completed.
// A year or month without a day sorts at the start of that year or month.
const key = (s: Stub): number[] => (s.arrived ? [1, s.arrived.y, s.arrived.m || 0, s.arrived.d || 0] : [0, 0, 0, 0]);
const byArrival = (a: Stub, b: Stub): number => {
  const ka = key(a), kb = key(b);
  for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i]! - kb[i]!;
  return (a.updatedAt || 0) - (b.updatedAt || 0) || a.id - b.id;
};

// List entries -> stubs, numbered 1…n in the order you finished them (newest last). Custom lists repeat entries,
// so each show counts once. The number counts every completed show, 18+ ones too, so it doesn't change when 18+ is
// switched on or off; 18+ stubs are left out unless `adult` is true.
// entries: [{ status, score, repeat, progress, updatedAt, startedAt, completedAt, media: { id, format, episodes, duration, isAdult, … } }]
type Entry = Pick<MediaList, 'status' | 'score' | 'repeat' | 'progress' | 'updatedAt' | 'startedAt' | 'completedAt'> & { media: Media };
export interface Stub {
  id: number; media: Media; updatedAt: number | null | undefined; boarded: Day | null; arrived: Day | null; days: number | null;
  route: Route; ride: { minutes: number | null; estimated: boolean }; score: ScoreText | null; rewatch: { count: number; now: boolean };
}
export type NumberedStub = Stub & { no: number };
export function stubs(entries: (Pick<MediaList, 'status' | 'score' | 'repeat' | 'progress' | 'updatedAt' | 'startedAt' | 'completedAt' | 'media'> | null | undefined)[] | null | undefined, { format, adult = false }: { format?: ScoreFormat | null; adult?: boolean } = {}): NumberedStub[] {
  const unique = [...new Map((entries || []).filter((e): e is Entry => !!e?.media).map(e => [e.media.id, e])).values()];
  const fmt = format || guessFormat(unique.map(e => e.score || 0));
  return unique.map((e): Stub => {
    const boarded = fuzzyDate(e.startedAt), arrived = fuzzyDate(e.completedAt);
    return {
      id: e.media.id,
      media: e.media,
      updatedAt: e.updatedAt,
      boarded,
      arrived,
      days: journeyDays(boarded, arrived),
      route: route(e.media, e.progress),
      ride: rideTime(e.media, e.progress),
      score: scoreText(e.score, fmt),
      rewatch: { count: e.repeat || 0, now: e.status === 'REPEATING' },
    };
  }).sort(byArrival).map((s, i) => ({ ...s, no: i + 1 })).filter(s => adult || !s.media.isAdult);
}

// Stubs grouped by the year you arrived, newest year first and newest stub first inside it. Stubs without a finish
// date get their own group at the end (year: null), never a made-up year.
export interface AlbumYear { year: number | null; label: string; stubs: NumberedStub[]; minutes: number }
export function album(list: NumberedStub[]): AlbumYear[] {
  const years = new Map<number | null, NumberedStub[]>();
  for (const s of [...list].sort((a, b) => b.no - a.no)) {
    const y = s.arrived?.y ?? null;
    if (!years.has(y)) years.set(y, []);
    years.get(y)!.push(s);
  }
  return [...years].sort(([a], [b]) => Number(a == null) - Number(b == null) || (b ?? 0) - (a ?? 0)).map(([year, stubs]) => ({
    year,
    label: year == null ? 'Arrival date not logged' : String(year),
    stubs,
    minutes: stubs.reduce((t, s) => t + (s.ride.minutes || 0), 0),
  }));
}

// Stub numbers print with at least four digits, like a ticket's serial: No. 0042.
export const serial = (no: number): string => String(no).padStart(4, '0');

// 1st, 2nd, 3rd, 4th … 11th, 12th, 13th … 21st: "your 214th completed show".
export function ordinal(n: number): string {
  const tens = n % 100, ones = n % 10;
  return `${n}${tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][ones] || 'th'}`;
}
