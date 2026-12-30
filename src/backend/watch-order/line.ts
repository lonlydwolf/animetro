// A franchise's line as the line page asks for it: find the series a search names, then walk AniList's relations
// from it (crawl), sort what's found into stops and transfers (classify) and give each stop its train service.
import type { Media } from '../integrations/anilist/types.js';
import { gql } from '../integrations/anilist/gql.js';
import { rankSearch } from './rank.js';
import { crawl, classify, service, type Service, type Stop } from './order.js';

// Each show's relations, and theirs: crawl() then knows two steps ahead what to ask for.
const FIELDS = `id title{english romaji} format status episodes duration season seasonYear startDate{year month day}
  averageScore popularity isAdult tags{name} coverImage{large color} bannerImage nextAiringEpisode{episode timeUntilAiring}
  relations{edges{relationType(version:2) node{id type relations{edges{relationType(version:2) node{id type}}}}}}`;

/** A stop on the line, with its train service worked out. */
export type LineStop = Stop & { svc: Service };
export interface Line { stops: LineStop[]; transfers: Stop[]; anchor: Stop; capped: boolean }
// adult(): 18+ titles are on (prefs.adult); off, AniList's search and the line leave them out.
export interface Adult { adult?: () => boolean }
const off = () => false;

/** What the typeahead shows of a series it suggests. */
export type Suggestion = Pick<Media, 'id' | 'popularity' | 'isAdult' | 'title' | 'format' | 'startDate' | 'coverImage'>;
// The series a half-typed title may mean: AniList's ten best matches, re-ranked (rankSearch).
export async function suggestSeries(q: string, { adult = off }: Adult = {}): Promise<Suggestion[]> {
  const d = await gql<{ Page: { media: Suggestion[] } }>(`query($s:String,$a:Boolean){Page(perPage:10){media(search:$s,type:ANIME,sort:SEARCH_MATCH,isAdult:$a){id popularity isAdult title{english romaji} format startDate{year} coverImage{medium}}}}`, { s: q, a: adult() ? undefined : false });
  return rankSearch(d.Page.media, q);
}

// The series a search names: AniList's ten best matches, re-ranked (rankSearch), or undefined if there are none.
export async function findSeries(q: string, { adult = off }: Adult = {}): Promise<number | undefined> {
  const d = await gql<{ Page: { media: Pick<Media, 'id' | 'popularity' | 'title'>[] } }>(`query($s:String,$a:Boolean){Page(perPage:10){media(search:$s,type:ANIME,sort:SEARCH_MATCH,isAdult:$a){id popularity title{english romaji}}}}`, { s: q, a: adult() ? undefined : false });
  return rankSearch(d.Page.media, q)[0]?.id;
}

// The stops AniList has for `ids`, up to 50 at a time (crawl asks in batches).
export const fetchStops = (ids: number[]): Promise<Stop[]> =>
  gql<{ Page: { media: Stop[] } }>(`query($ids:[Int]){Page(perPage:50){media(id_in:$ids,type:ANIME){${FIELDS}}}}`, { ids }).then(d => d.Page.media);

// The line through show `id`. found(n) hears how many stops the crawl has found so far.
export async function getLine(id: number, { adult = off, found }: Adult & { found?: (n: number) => void } = {}): Promise<Line> {
  const graph = await crawl(id, fetchStops, found);
  const { stops, transfers, anchor } = classify(id, graph, { adult: adult() });
  return { stops: stops.map((m): LineStop => Object.assign(m, { svc: service(m, anchor) })), transfers, anchor, capped: graph.capped };
}
