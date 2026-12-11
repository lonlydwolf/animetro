// What the browsing screens ask AniList for: Search's trending shows and popular episodes about to air, Explore's
// filter choices and result pages, and the gacha's random pulls. The filters' rules are filters.ts.
import type { Airing, CardMedia, Media, MediaTag, PageInfo } from '../integrations/anilist/types.js';
import { gql } from '../integrations/anilist/gql.js';
import { seenIds } from '../library/index.js';
import { CARD } from '../integrations/anilist/media.js';
import { browseVars, type BrowseChoice } from './filters.js';
import { pullVars, type PullChoice } from './gacha.js';
import { countPages } from './probe.js';

/** An episode about to air, with the show fields Search's "Next departures" card reads. */
export type Soon = Pick<Airing, 'episode' | 'airingAt'> & { media: Media };
export interface WhatsOn { trending: CardMedia[]; soon: () => Soon[] }

/** Search's front page: what's trending, and the next four popular episodes to air after `now` (AniList's seconds).
 * Ask for soon() when drawing it: the page waits for your list in between, and 18+ can be switched off meanwhile. */
export async function whatsOn({ adult, now }: { adult: () => boolean; now: number }): Promise<WhatsOn> {
  const d = await gql<{ trending: { media: CardMedia[] }; soon: { airingSchedules: Soon[] } }>(`query($now:Int,$a:Boolean){
  trending: Page(perPage:14){ media(type:ANIME,sort:TRENDING_DESC,isAdult:$a){ ${CARD} } }
  soon: Page(perPage:40){ airingSchedules(airingAt_greater:$now,sort:TIME){ episode airingAt media{ id isAdult popularity episodes title{english romaji} coverImage{medium color} } } }
}`, { now, a: adult() ? undefined : false });
  // the schedule can't be asked to leave 18+ out, so it's filtered here; under 8,000 viewers is too obscure to list
  const soon = () => d.soon.airingSchedules.filter(a => (!a.media.isAdult || adult()) && (a.media.popularity ?? 0) > 8000).slice(0, 4);
  return { trending: d.trending.media, soon };
}

/** Explore's filter choices: AniList's genres and tags (Hentai and 18+ tags only with 18+ on), and every tag name
 * AniList knows, for checking what a rider types. */
export interface FilterOptions { genres: string[]; tags: string[]; known: Set<string> }
export async function filterOptions({ adult }: { adult: () => boolean }): Promise<FilterOptions> {
  const d = await gql<{ GenreCollection: string[]; MediaTagCollection: MediaTag[] }>(`{ GenreCollection MediaTagCollection{ name category isAdult } }`);
  return {
    genres: d.GenreCollection.filter(g => g !== 'Hentai' || adult()),
    tags: d.MediaTagCollection.filter(t => !t.isAdult || adult()).map(t => t.name),
    known: new Set(d.MediaTagCollection.map(t => t.name)),
  };
}

const BROWSE = `query($page:Int,$adult:Boolean,$not:[Int],$search:String,$genre_in:[String],$tag_in:[String],$genre_not_in:[String],$tag_not_in:[String],
  $format:MediaFormat,$season:MediaSeason,$seasonYear:Int,$status:MediaStatus,$score:Int,$sort:[MediaSort]){
  Page(page:$page,perPage:30){ pageInfo{hasNextPage}
    media(type:ANIME,isAdult:$adult,id_not_in:$not,search:$search,genre_in:$genre_in,tag_in:$tag_in,genre_not_in:$genre_not_in,tag_not_in:$tag_not_in,
      format:$format,season:$season,seasonYear:$seasonYear,status:$status,averageScore_greater:$score,sort:$sort){ ${CARD} } } }`;
/** One page of Explore's results, 30 a page. `fresh` leaves out everything you've started, finished or dropped
 * ("new to me"), which needs your list. */
export async function browse(choice: BrowseChoice, { adult, page, fresh }: { adult: () => boolean; page: number; fresh: boolean }): Promise<{ media: CardMedia[]; pageInfo: PageInfo }> {
  const vars: ReturnType<typeof browseVars> & { not?: number[] } = browseVars(choice, adult());
  if (fresh) vars.not = await seenIds();
  return (await gql<{ Page: { media: CardMedia[]; pageInfo: PageInfo } }>(BROWSE, { ...vars, page })).Page;
}

/** A show a pull landed on: the card fields (popularity included, for its rarity). */
export type Pulled = CardMedia & { popularity?: number | null };
type PullVars = ReturnType<typeof pullVars> & { not?: number[] };
const ARGS = 'type:ANIME,isAdult:$adult,id_not_in:$not,popularity_greater:$pop,genre:$genre,genre_not_in:$gnot,tag_not_in:$tnot,startDate_greater:$from,startDate_lesser:$to';
const VARS = '$adult:Boolean,$not:[Int],$pop:Int,$genre:String,$gnot:[String],$tnot:[String],$from:FuzzyDateInt,$to:FuzzyDateInt';

// How many shows match, exactly (see probe.ts): every match can then be pulled.
function count(f: PullVars): Promise<number> {
  return countPages(async positions => {
    const parts = positions.map((p, i) => `p${i}: Page(page:${p},perPage:1){ media(${ARGS},sort:ID){id} }`);
    const d = await gql<Record<string, { media: { id: number }[] } | null | undefined>>(`query(${VARS}){ ${parts.join(' ')} }`, f);
    return positions.filter((_, i) => d[`p${i}`]?.media.length);
  });
}

const totals = new Map<string, number>(); // filter key -> how many shows match (memory only)
/** n random shows that match, each at most once (a repeat position is dropped), in one aliased request. `fresh`
 * leaves out everything you've started, finished or dropped. Throws when nothing matches. */
export async function pull(n: number, choice: PullChoice, { adult, fresh }: { adult: () => boolean; fresh: boolean }): Promise<Pulled[]> {
  const f: PullVars = { ...pullVars(choice, adult()), not: fresh ? await seenIds() : undefined };
  const key = JSON.stringify({ ...f, not: !!f.not });
  const total = totals.get(key) ?? (await count(f));
  totals.set(key, total);
  if (!total) throw new Error('No shows match these settings. Loosen a filter.');
  // Random positions, all n pulls in one aliased request.
  const parts = Array.from({ length: n }, (_, i) => {
    const page = 1 + Math.floor(Math.random() * total);
    return `p${i}: Page(page:${page},perPage:1){ media(${ARGS},sort:ID){ ${CARD} } }`;
  });
  const d = await gql<Record<string, { media: Pulled[] }>>(`query(${VARS}){ ${parts.join(' ')} }`, f);
  const seen = new Set<number>();
  return Object.values(d).map(p => p.media[0]).filter((m): m is Pulled => !!m && !seen.has(m.id) && !!seen.add(m.id));
}
