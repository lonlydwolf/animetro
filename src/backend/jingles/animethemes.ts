// Opening jingles: asks AnimeThemes (animethemes.moe: free, no key, CORS open, 90 requests a minute) for a show's
// opening and ending themes. Off by default: the anime page and the quiz only call findThemes() once it's on, and
// findThemes() refuses to send anything while it's off. themes.ts reads the answer.
import { jinglesOn } from './setting.js';
import { themeList, type ATAnime, type Themes } from './themes.js';

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

const API = 'https://graphql.animethemes.moe/';

// Everything the page shows about a theme, and the files to play it from: each video lists the audio file cut from it.
const FIELDS = `slug siteUrl animethemes$TYPE{ type sequence slug group{ name } song{ title{ romaji native } performances{ as alias artist{ name{ main } } } }
  animethemeentries{ version episodes videos{ nodes{ link resolution size audio{ link mimetype size } } } } }`;

export class JinglesOff extends Error {
  constructor() { super('Opening jingles are off, so AnimeThemes was not asked.'); this.name = 'JinglesOff'; }
}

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
