// A show's opening and ending themes as AnimeThemes (animethemes.moe) knows them: its answer turned into a theme list,
// and which file of a theme this browser can play. Pure logic (no DOM, no network), so it runs in plain Node
// (tests/backend/jingles/themes.test.mjs). animethemes.ts asks AnimeThemes; quiz.ts has the quiz's rules.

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

const OGG = 'audio/ogg; codecs="opus"', WEBM = 'audio/webm; codecs="opus"';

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
