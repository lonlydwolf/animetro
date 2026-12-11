// Taste match for For you: who you are from the tags and genres in your AniList statistics, and how well a show
// fits that. Pure functions, with no DOM, storage or network, so they run in plain Node
// (tests/backend/discovery/taste.test.mjs).
import type { Media, UserAnimeStatistics } from '../integrations/anilist/types.js';

type Stats = UserAnimeStatistics;

// Who you are, from tags and genres in your stats: each weighted by how many you've watched (square-rooted,
// so "School" doesn't drown everything) and how you score them compared to your average.
const SKIP = new Set(['Cast-Main Cast', 'Demographic', 'Technical']);
const BLAND = new Set(['Heterosexual', 'Primarily Teen Cast', 'Primarily Adult Cast', 'Primarily Male Cast', 'Primarily Female Cast']); // on half of all anime, so they say nothing about taste
const counts = (name: string, category: string | null | undefined = '') => !SKIP.has(category ?? '') && !BLAND.has(name) && !(category ?? '').startsWith('Sexual');
export interface Taste { tags: Map<string, number>; genres: Map<string, number> }
export function taste(s: Stats): Taste {
  const mean = s.meanScore || 0;
  const weigh = (count: number, m: number | undefined) => Math.sqrt(count) * (mean && m ? Math.min(1.8, Math.max(0.4, 1 + (m - mean) / 10)) : 1);
  const norm = (entries: [string, number][]) => {
    const top = Math.max(1e-9, ...entries.map(e => e[1]));
    return new Map(entries.map(([k, v]): [string, number] => [k, v / top]).sort((a, b) => b[1] - a[1]));
  };
  const tags = (s.tags || []).flatMap(t => (t?.tag && t.count >= 2 && counts(t.tag.name, t.tag.category) ? [{ ...t, tag: t.tag }] : []));
  return {
    tags: norm(tags.map((t): [string, number] => [t.tag.name, weigh(t.count, t.meanScore)])),
    genres: norm((s.genres || []).map((g): [string, number] => [g.genre, weigh(g.count, g.meanScore)])),
  };
}

// 0-100 "match": how much of a show is your thing, plus a little bit of how good it is.
// Tag fit is the *share* of a show's tag strength that you like (+1 so a show with two tags can't ace it),
// so shows with piles of tags don't win just by having more of them.
export function match(m: Pick<Media, 'tags' | 'genres' | 'averageScore'>, t: Taste): { pct: number; why: string[] } {
  let raw = 0, mass = 0;
  const hits: [string, number][] = [];
  for (const x of m.tags || []) {
    if (!counts(x.name, x.category)) continue;
    const r = (x.rank ?? 0) / 100, w = (t.tags.get(x.name) || 0) * r;
    mass += r;
    raw += w;
    if (w) hits.push([x.name, w]);
  }
  const g = (m.genres || []).map(x => t.genres.get(x) || 0);
  const fit = 0.6 * (raw / (mass + 1)) + 0.4 * (g.length ? g.reduce((a, b) => a + b, 0) / g.length : 0);
  return {
    // ponytail: 0.65 is where real candidates top out (checked on two lists); retune if matches all read 100%
    pct: Math.round(100 * (0.8 * Math.min(1, fit / 0.65) + 0.2 * (m.averageScore || 60) / 100)),
    why: hits.sort((a, b) => b[1] - a[1]).slice(0, 2).map(h => h[0]),
  };
}
