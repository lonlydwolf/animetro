// Opening jingles: a show's opening and ending themes, from AnimeThemes (animethemes.moe: free, no key, CORS open,
// 90 requests a minute). Off by default. While it's off, nothing is asked of AnimeThemes or loaded from it: the
// anime page and the quiz only call findThemes() once it's on, and findThemes() refuses to send anything while it's off.
// The network call is kept apart from the pure functions below it (themeList, pickSource, the quiz helpers), so
// tests/jingles.test.mjs runs those without a browser or the network, as episodes.js does with Kitsu.
import type { Media, MediaList } from './anilist.js';
import { store, title } from './api.js';

// AnimeThemes' GraphQL answer, as far as FIELDS asks for it. Any of it can be missing.
interface ATVideo { link?: string | null; resolution?: number | null; size?: number | null; audio?: { link?: string | null; mimetype?: string | null; size?: number | null } | null }
interface ATEntry { version?: number | null; episodes?: string | null; videos?: { nodes?: (ATVideo | null)[] | null } | null }
interface ATPerformance { as?: string | null; alias?: string | null; artist?: { name?: { main?: string | null } | null } | null }
interface ATTheme {
  type?: string | null; sequence?: number | null; slug?: string | null; group?: { name?: string | null } | null;
  song?: { title?: { romaji?: string | null; native?: string | null } | null; performances?: (ATPerformance | null)[] | null } | null;
  animethemeentries?: (ATEntry | null)[] | null;
}
export interface ATAnime { slug?: string | null; siteUrl?: string | null; animethemes?: (ATTheme | null)[] | null }

export type ThemeType = 'OP' | 'ED' | 'IN';
export interface Theme {
  key: string; type: ThemeType; n: number | null; label: string; group: string; song: string; artists: string[]; episodes: string;
  audio: { link: string; size: number } | null;
  video: { link: string; resolution: number | null; size: number } | null;
}
export interface Themes { slug: string | null | undefined; siteUrl: string | null | undefined; themes: Theme[] }
export type CanPlay = (type: string) => string;
type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

const API = 'https://graphql.animethemes.moe/';
const KEY = 'animetro.jingles'; // '1' while on, absent while off
export const jinglesOn = () => store.get(KEY) === '1';
export const setJingles = (on: boolean): void => store.set(KEY, on ? '1' : null);
// Calls back with the new setting when another tab (or window of the app) switches it, so an open page can stop its
// audio and drop what it had queued: off in one tab means off in all of them. Returns a function that stops listening.
export function onJinglesChange(callback: (on: boolean) => void): () => void {
  const heard = (e: StorageEvent) => {
    if (e.storageArea && e.storageArea !== localStorage) return;
    if (e.key === KEY || e.key === null) callback(jinglesOn()); // null: all of this site's storage was cleared
  };
  addEventListener('storage', heard);
  return () => removeEventListener('storage', heard);
}

export const CLIP = 15; // seconds of an opening the quiz plays before you have to guess
const OGG = 'audio/ogg; codecs="opus"', WEBM = 'audio/webm; codecs="opus"';

// Everything the page shows about a theme, and the files to play it from: each video lists the audio file cut from it.
const FIELDS = `slug siteUrl animethemes$TYPE{ type sequence slug group{ name } song{ title{ romaji native } performances{ as alias artist{ name{ main } } } }
  animethemeentries{ version episodes videos{ nodes{ link resolution size audio{ link mimetype size } } } } }`;

export class JinglesOff extends Error {
  constructor() { super('Opening jingles are off, so AnimeThemes was not asked.'); this.name = 'JinglesOff'; }
}

// ---- network ------------------------------------------------------------------
// AnimeThemes allows 90 requests a minute. If it refuses one (429), or says none are left, nothing more is sent for
// a minute: the page says so instead of hammering it. (Its counter headers may not be readable cross-origin; then
// only a refusal pauses.)
let pausedUntil = 0;
const busy = () => new Error('AnimeThemes asked for a short break. Try again in a minute.');
const known = new Map<string, Promise<Themes | null>>(); // `${type}:${id}` -> promise of the answer, for this page only (a failed lookup is asked again)

// What AnimeThemes has for an AniList show: { slug, siteUrl, themes } (themes from themeList()), or null if it
// doesn't have the show. type 'OP' asks for openings only (the quiz). Rejects without sending anything while
// Opening jingles is off (on: false). fetch can be swapped for a test.
export function findThemes(id: number, { type = '', on = jinglesOn(), fetch: get = globalThis.fetch }: { type?: '' | 'OP' | 'ED'; on?: boolean; fetch?: Fetch } = {}): Promise<Themes | null> {
  if (!on) return Promise.reject(new JinglesOff());
  if (!Number.isInteger(id) || id <= 0) return Promise.resolve(null);
  const k = `${type}:${id}`;
  if (!known.has(k)) {
    const p = ask<{ findAnimeByExternalSite?: (ATAnime | null)[] | null }>(`query($id:[Int!]){ findAnimeByExternalSite(site: ANILIST, id: $id){ ${FIELDS.replace('$TYPE', type ? `(type: ${type === 'OP' ? 'OP' : 'ED'})` : '')} } }`, { id: [id] }, get)
      .then((d): Themes | null => {
        const anime = d.findAnimeByExternalSite?.[0];
        return anime ? { slug: anime.slug, siteUrl: anime.siteUrl, themes: themeList(anime) } : null;
      });
    known.set(k, p);
    p.catch(() => { if (known.get(k) === p) known.delete(k); });
  }
  return known.get(k)!; // set just above if it wasn't there
}

async function ask<T>(query: string, variables: Record<string, unknown>, get: Fetch): Promise<T> {
  if (Date.now() < pausedUntil) throw busy();
  let res: Response;
  try {
    res = await get(API, {
      method: 'POST', credentials: 'omit', // AnimeThemes sets a session cookie; Animetro never sends it one back
      signal: AbortSignal.timeout(15_000), // a look-up that hangs counts as unreachable instead of holding up the quiz
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables }),
    });
  } catch { throw new Error("Couldn't reach AnimeThemes. Check your connection and try again."); }
  // a test's stand-in response may have no headers at all
  const left = (res.headers as Headers | undefined)?.get?.('X-RateLimit-Remaining');
  if (res.status === 429 || (left != null && left.trim() !== '' && +left <= 0)) pausedUntil = Date.now() + 60_000;
  if (res.status === 429) throw busy();
  if (!res.ok) throw new Error(`AnimeThemes answered ${res.status}. Try again later.`);
  type Answer = { data?: T | null; errors?: { message?: string }[] };
  const json = await (res.json() as Promise<Answer>).catch((): Answer => ({}));
  if (!json.data) throw new Error(json.errors?.[0]?.message ? `AnimeThemes: ${json.errors[0].message}` : 'AnimeThemes sent an empty answer.');
  return json.data;
}

// ---- pure: themes ---------------------------------------------------------------
// Only AnimeThemes' own file servers, over https (the Content-Security-Policy allows only these two anyway).
const onHost = (u: string | null | undefined, host: string): string => {
  if (!u) return '';
  try { const url = new URL(u); return url.protocol === 'https:' && url.hostname === host && !url.username ? url.href : ''; } catch { return ''; }
};
const ORDER: Readonly<Record<ThemeType, number>> = { OP: 0, ED: 1, IN: 2 };
const isType = (t: string | null | undefined): t is ThemeType => t === 'OP' || t === 'ED' || t === 'IN';

// AnimeThemes' anime (findAnimeByExternalSite) -> its themes, openings first, then endings, then insert songs:
//   { key, type, n, label ('OP1'), group ('TV Version' or ''), song ('' when unknown), artists [names],
//     episodes ('1–16' or ''), audio { link, size } | null, video { link, resolution, size } | null }
// The files come from the first version with any (later versions are usually the same song re-cut); video is that
// version's smallest one, whose sound is the fallback where Ogg can't play.
export function themeList(anime: ATAnime | null | undefined): Theme[] {
  const out = (anime?.animethemes || []).filter((t): t is ATTheme & { type: ThemeType } => !!t && isType(t.type)).map((t, i): Theme => {
    const entries = (t.animethemeentries || []).filter((e): e is ATEntry => !!e);
    const videos = entries.map(e => (e.videos?.nodes || []).filter((v): v is ATVideo => !!v)).find(v => v.length) || [];
    const a = videos.map(v => v.audio).find(x => onHost(x?.link, 'a.animethemes.moe'));
    const v = videos.filter(x => onHost(x.link, 'v.animethemes.moe'))
      .sort((x, y) => (x.resolution ?? Infinity) - (y.resolution ?? Infinity) || (x.size || 0) - (y.size || 0))[0];
    const n = t.sequence || null, group = (t.group?.name || '').trim();
    // AnimeThemes' slug keeps the number when the sequence doesn't: a TV version of ED1 is 'ED1-TV'
    const label = String(t.slug || '').match(new RegExp(`^${t.type}\\d*`))?.[0] || `${t.type}${n ?? ''}`;
    return {
      key: `${label}${group ? `-${group}` : ''}-${i}`.replace(/[^\w-]+/g, '_'),
      type: t.type, n, label, group,
      song: (t.song?.title?.romaji || t.song?.title?.native || '').trim(),
      artists: [...new Set((t.song?.performances || []).map(artist).filter((a): a is string => !!a))],
      episodes: episodeRange(entries.map(e => e.episodes)),
      audio: a ? { link: onHost(a.link, 'a.animethemes.moe'), size: a.size || 0 } : null,
      video: v ? { link: onHost(v.link, 'v.animethemes.moe'), resolution: v.resolution || null, size: v.size || 0 } : null,
    };
  });
  return out.sort((x, y) => ORDER[x.type] - ORDER[y.type] || (x.n ?? Infinity) - (y.n ?? Infinity)); // stable: AnimeThemes' order otherwise
}

// A performer as credited: the alias they sang under if any, and the character they sang as.
function artist(p: ATPerformance | null): string {
  const name = (p?.alias || p?.artist?.name?.main || '').trim();
  return name && (p?.as ? `${name} (as ${p.as.trim()})` : name);
}

// Episode lists from every version ('1-14, 16', '17-27', '28') -> one range ('1–28'). Anything that isn't plain
// numbers ('OVA', 'BD 1-3') is shown as AnimeThemes wrote it.
export function episodeRange(list: readonly unknown[] | null | undefined): string {
  const given = [...new Set((list || []).filter((s): s is string => typeof s === 'string' && !!s.trim()).map(s => s.trim()))];
  const nums = new Set<number>();
  for (const s of given) {
    for (const part of s.split(',')) {
      const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
      if (!m) return given.join(', ');
      const a = +m[1]!, b = +(m[2] ?? m[1]!);
      if (b < a || b - a > 5000) return given.join(', ');
      for (let n = a; n <= b; n++) nums.add(n);
    }
  }
  const sorted = [...nums].sort((x, y) => x - y), runs: [number, number][] = [];
  for (const n of sorted) {
    const last = runs.at(-1);
    if (last && n === last[1] + 1) last[1] = n; else runs.push([n, n]);
  }
  return runs.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(', ');
}

// The file to play: the Ogg audio where the browser says it can play it, else the smallest WebM video (its sound
// plays in an <audio> element; the picture is never shown), else null. canPlay: an <audio>'s canPlayType.
export interface Source { src: string; kind: 'ogg' | 'webm'; size: number }
export function pickSource(theme: Pick<Theme, 'audio' | 'video'> | null | undefined, canPlay: CanPlay): Source | null {
  if (theme?.audio && canPlay(OGG)) return { src: theme.audio.link, kind: 'ogg', size: theme.audio.size };
  if (theme?.video && (canPlay(WEBM) || canPlay('video/webm'))) return { src: theme.video.link, kind: 'webm', size: theme.video.size };
  return null;
}
// For when the Ogg file fails to play although canPlayType said it could: the same question, with Ogg ruled out.
export const withoutOgg = (canPlay: CanPlay): CanPlay => t => (t.startsWith('audio/ogg') ? '' : canPlay(t));
// Whether a media error means this browser can't play the file (decode error, or format not supported), which the
// WebM fallback can fix, rather than a download that failed (aborted, network), which it can't.
export const unplayable = (err: { code?: number } | null | undefined): boolean => err?.code === 3 || err?.code === 4;

// Whether an <audio>'s duration (and so a seek bar or a total) can be trusted. AnimeThemes' Ogg files carry no
// length, and WebKit (Safari, the Mac app, every iOS browser) only estimates it, wrongly: a 1:30 opening shows as 2:40.
// Chrome and Firefox read the real length, and WebM files state it. kind: pickSource's 'ogg' or 'webm'.
export const isWebKit = (ua: string | null | undefined): boolean => /AppleWebKit\//.test(ua || '') && !/(Chrome|Chromium|Edg|OPR)\//.test(ua || '');
export const lengthTrusted = (kind: Source['kind'] | null | undefined, ua = ''): boolean => kind !== 'ogg' || !isWebKit(ua);

// "OP1 · Yuusha by YOASOBI" style parts, for the page and the quiz's reveal.
export const songLine = (t: Pick<Theme, 'song' | 'artists'>): string => [t.song ? `“${t.song}”` : 'Untitled', t.artists.length ? `by ${t.artists.join(', ')}` : ''].filter(Boolean).join(' ');

// ---- pure: the quiz -----------------------------------------------------------------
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
