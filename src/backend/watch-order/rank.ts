// Which of AniList's search results a typed title most likely means. Pure logic, so it runs in plain Node.
import type { Media } from '../integrations/anilist/types.js';

// AniList's SEARCH_MATCH loves obscure synonym hits ("Demon Slayer" -> a 1996 OVA called Onigiri).
// Re-rank: exact title match, then titles containing the query by popularity, then the rest as-is.
export function rankSearch<M extends Pick<Media, 'title' | 'popularity'>>(list: M[], q: string): M[] {
  const n = (s: string | null | undefined) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const want = n(q);
  const names = (m: M) => [n(m.title?.english), n(m.title?.romaji)];
  const tier = (m: M) => (names(m).includes(want) ? 0 : names(m).some(t => t.includes(want)) ? 1 : 2);
  return list.map((m, i) => ({ m, i })).sort((a, b) => tier(a.m) - tier(b.m) || (tier(a.m) === 1 ? (b.m.popularity ?? 0) - (a.m.popularity ?? 0) : a.i - b.i)).map(x => x.m);
}
