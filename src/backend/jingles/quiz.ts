// Name that opening's rules: which shows are in the pool, a round's order and choices, which opening plays and where its
// clip starts, and the rank at the end. Pure logic (no DOM, no network; the random numbers can be passed in), so it runs
// in plain Node (tests/backend/jingles/quiz.test.mjs).
import type { Media, MediaList } from '../integrations/anilist/types.js';
import { title } from '../integrations/anilist/media.js';
import { pickSource, type CanPlay, type Theme } from './themes.js';

export const CLIP = 15; // seconds of an opening the quiz plays before you have to guess

// The quiz's shows: everything on your list you've started or finished (not Planning), 18+ only when 18+ is on.
// entries: AniList list entries { status, media }. Returns { id, name, cover, color, isAdult } per show.
export interface QuizShow { id: number; name: string; cover: string; color: string; isAdult: boolean }
export function quizPool(entries: (Pick<MediaList, 'status' | 'media'> | null | undefined)[] | null | undefined, adult = false): QuizShow[] {
  const seen = new Set<number>();
  return (entries || []).filter((e): e is Pick<MediaList, 'status'> & { media: Media } => !!e?.media && e.status !== 'PLANNING' && (adult || !e.media.isAdult) && !seen.has(e.media.id) && !!seen.add(e.media.id))
    .map(({ media: m }): QuizShow => ({ id: m.id, name: title(m), cover: m.coverImage?.large || '', color: m.coverImage?.color || '', isAdult: !!m.isAdult }));
}

// A rough franchise key: the first two words of the title. "Attack on Titan Season 3" and "Attack on Titan" share
// one, so a round never asks you to tell seasons of the same show apart by their music.
export function showKey(name: string | null | undefined): string {
  const words = String(name || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9぀-ヿ一-鿿]+/g, ' ').trim().split(' ').filter(Boolean);
  if (words[0] === 'the' && words.length > 1) words.shift();
  return words.slice(0, 2).join(' ');
}

// Fisher–Yates on a copy. rand: () => [0, 1), injectable for tests.
export function shuffle<T>(list: readonly T[], rand: () => number = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

// The order the quiz tries shows in: your pool shuffled, one show per franchise.
export function quizOrder<S extends Pick<QuizShow, 'name'>>(pool: readonly S[], rand: () => number = Math.random): S[] {
  const keys = new Set<string>();
  return shuffle(pool, rand).filter(m => { const k = showKey(m.name); return !keys.has(k) && !!keys.add(k); });
}

// n choices for a round: the answer and n-1 other shows from the pool, each from a different franchise when the
// pool allows (else any other shows with different names), in random order.
export function quizChoices<S extends Pick<QuizShow, 'id' | 'name'>>(answer: S, pool: readonly S[], rand: () => number = Math.random, n = 4): S[] {
  const picks = [answer], keys = new Set([showKey(answer.name)]), others = shuffle(pool.filter(m => m.id !== answer.id), rand);
  for (const m of others) {
    if (picks.length >= n) break;
    const k = showKey(m.name);
    if (!keys.has(k)) { keys.add(k); picks.push(m); }
  }
  for (const m of others) {
    if (picks.length >= n) break;
    if (!picks.some(p => p.id === m.id || p.name === m.name)) picks.push(m);
  }
  return shuffle(picks, rand);
}

// The opening to play for a show: a random one of its openings that can be played here, or null.
export function pickOpening<T extends Theme>(themes: readonly T[] | null | undefined, canPlay: CanPlay, rand: () => number = Math.random): T | null {
  const ops = (themes || []).filter(t => t.type === 'OP' && pickSource(t, canPlay));
  return ops.length ? ops[Math.floor(rand() * ops.length)] ?? null : null; // no draw when there's nothing to pick
}

// How far into the file a clip may reach. With a length that can be trusted: what has arrived (the clip is cued inside
// it), so it always fits. Without one: the first SURE_END seconds. TV-size openings run about 90 seconds and even most
// TV shorts' run 45 or more, so a clip fits whatever the real length is; for the rare one under 30, the quiz treats the
// song ending as the end of the clip.
export const SURE_END = 30;
export const clipEnd = (arrived: number, trusted: boolean): number => (trusted ? arrived : Math.min(arrived, SURE_END));

// Where the clip starts: somewhere in the first 90 seconds (a TV-size opening) that leaves a whole clip to hear.
export function clipStart(duration: number, rand: () => number = Math.random, len: number = CLIP): number {
  if (!Number.isFinite(duration) || duration <= len + 1) return 0;
  return Math.floor(rand() * (Math.min(duration, 90) - len));
}

// The end-of-round rank, from the same train tiers as the rider rank on My pass.
const RANKS: readonly (readonly [min: number, name: string, line: string])[] = [
  [1, 'Galaxy Express', 'Perfect pitch. You know every departure melody on your line.'],
  [0.8, 'Shinkansen', 'Blink and you’d miss it: you named nearly every one.'],
  [0.6, 'Limited Express', 'Most stops called right. A few more laps and it’s a clean sweep.'],
  [0.4, 'Rapid', 'Some tunes stuck. Those openings you skipped are catching up with you.'],
  [0.2, 'Local', 'Stopping at every station. Maybe stop skipping the openings?'],
  [0, 'Platform Ticket', 'Everyone starts somewhere. Ride a few more lines and try again.'],
];
export function verdict(score: number, total: number): { name: string; line: string } {
  const f = total ? score / total : 0;
  const [, name, line] = RANKS.find(([min]) => f >= min) ?? RANKS.at(-1)!; // the last rank starts at 0
  return { name, line };
}
