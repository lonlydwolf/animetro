// For you's picks: sequels you skipped, shows on your taste line, hidden gems, what fans of your favourites loved, and
// your Planning list, each ranked by how well it fits your taste. Pure functions over what AniList sent, with no DOM,
// storage or network, so they run in plain Node (tests/backend/discovery/picks.test.mjs). The AniList side is
// for-you.ts; the rider's 18+ setting comes in as `adult`.
import { relations, title } from '../integrations/anilist/media.js';
import type { Media, MediaList, MediaListCollection, MediaListStatus, MediaRelation, UserAnimeStatistics } from '../integrations/anilist/types.js';
import { match, type Taste } from './taste.js';

/** The first For you request: your stats, your top-scored finished shows with their recommendations, and your
 * Completed and Planning lists. */
export interface YouAnswer {
  User: { statistics: { anime: UserAnimeStatistics } };
  loved: { mediaList: (Pick<MediaList, 'score'> & { media: Media & { recommendations: { nodes: { rating: number; mediaRecommendation: Media | null }[] } } })[] };
  done: MediaListCollection<{ media: Media }>;
  plan: MediaListCollection<{ media: Media }>;
}
// the discovery aliases ask each show's relations for their type only; next asks for the card fields
type Related = Omit<Media, 'relations'> & { relations: { edges: ({ relationType?: MediaRelation | null } | null)[] } | null };
/** The second request: shows per taste tag (line0…, gem0…) and the sequels found in the first (next). */
export type Found = { [k: `line${number}` | `gem${number}`]: { media: Related[] } } & { next: { media: Media[] } };

export type Fit = ReturnType<typeof match>;
export interface Picked { m: Media; r: Fit }
export interface Picks {
  /** Taste tags, strongest first. */
  tags: string[];
  /** Whether the rider scores shows (the hints say "rate highest" rather than "watch most"). */
  scored: boolean;
  /** Your list, show id -> status, for the cards. */
  list: Map<number, MediaListStatus | null>;
  /** For each sequel found, the finished show it follows (more than the 12 shown, for the hint). */
  after: Map<number, string>;
  next: Picked[];
  line: Picked[];
  gems: Picked[];
  fans: (Picked & { because: string[] })[];
  plan: Picked[];
}

const SHOWS = new Set<string | null | undefined>(['TV', 'TV_SHORT', 'MOVIE', 'ONA', 'OVA']); // discovery skips specials, music videos and promos
const SEEN = new Set<MediaListStatus | null | undefined>(['COMPLETED', 'CURRENT', 'REPEATING', 'PAUSED', 'DROPPED']);

/** The taste tags the second request asks about, one aliased page each (tag_in means "has ALL these tags"). */
export const askedTags = (t: Taste): string[] => [...t.tags.keys()].slice(0, 5);

/** Sequels to things you finished that you haven't started yet: sequel id -> the title it follows. */
export function sequelsAfter(done: YouAnswer['done'], list: Map<number, MediaListStatus | null>): Map<number, string> {
  const seen = (id: number) => SEEN.has(list.get(id));
  const after = new Map<number, string>();
  for (const { media: m } of done.lists.flatMap(l => l.entries)) {
    for (const e of relations(m)) {
      const x = e.node;
      if (e.relationType === 'SEQUEL' && x.type === 'ANIME' && x.format !== 'MUSIC' && x.status !== 'NOT_YET_RELEASED' && !seen(x.id) && !after.has(x.id)) after.set(x.id, title(m));
    }
  }
  return after;
}

/** Every section, ranked. Each show appears in one section only, in the order the page shows them. */
export function pickSections(you: YouAnswer, found: Found, t: Taste, list: Map<number, MediaListStatus | null>, after: Map<number, string>, { adult }: { adult: boolean }): Picks {
  const okAdult = (m: Pick<Media, 'isAdult'>) => !m.isAdult || adult;
  // Discovery only suggests where a story starts: no season 3s, and no specials hanging off another show.
  const merged = (alias: string) => Object.entries(found).filter(([k]) => k.startsWith(alias)).flatMap(([, v]): (Related | Media)[] => v.media)
    .filter(m => SHOWS.has(m.format) && !(m.relations?.edges ?? []).some(x => x?.relationType === 'PREQUEL' || x?.relationType === 'PARENT'));

  const shown = new Set<number>();
  const ranked = (arr: Media[], n: number): Picked[] => [...new Map(arr.filter(m => okAdult(m) && !shown.has(m.id)).map(m => [m.id, m])).values()]
    .map(m => ({ m, r: match(m, t) })).sort((a, b) => b.r.pct - a.r.pct).slice(0, n).map(x => (shown.add(x.m.id), x));

  const next = ranked(found.next.media, 12);
  const line = ranked(merged('line'), 18);
  const gems = ranked(merged('gem'), 12);

  // Fans of your highest-rated shows also loved...
  const pool = new Map<number, { m: Media; score: number; because: string[] }>();
  you.loved.mediaList.forEach(({ score, media }, i) => {
    const weight = (score || 70 - i) / 10;
    for (const n of media.recommendations.nodes) {
      const r = n.mediaRecommendation;
      if (!r || !okAdult(r) || n.rating <= 0 || list.has(r.id) || shown.has(r.id)) continue;
      const p = pool.get(r.id) || { m: r, score: 0, because: [] };
      p.score += weight * Math.log2(n.rating + 1);
      p.because.push(title(media));
      pool.set(r.id, p);
    }
  });
  const fans = [...pool.values()].sort((a, b) => b.score - a.score).slice(0, 12).map(p => ({ m: p.m, r: match(p.m, t), because: p.because }));

  const plan = ranked(you.plan.lists.flatMap(l => l.entries).map(x => x.media), 12);
  return { tags: [...t.tags.keys()], scored: (you.User.statistics.anime.meanScore ?? 0) > 0, list, after, next, line, gems, fans, plan };
}
