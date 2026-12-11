// What the browsing screens ask AniList for: Search's trending shows and popular episodes about to air, Explore's
// filter choices and result pages, and the gacha's random pulls. The filters' rules are filters.ts.
import type { Airing, CardMedia, Media, MediaTag, PageInfo } from '../../anilist.js';
import { gql, CARD, seenIds } from '../../api.js';
import { browseVars, type BrowseChoice } from './filters.js';

/** An episode about to air, with the show fields Search's "Next departures" card reads. */
export type Soon = Pick<Airing, 'episode' | 'airingAt'> & { media: Media };
export interface WhatsOn { trending: CardMedia[]; soon: Soon[] }

/** Search's front page: what's trending, and the next four popular episodes to air after `now` (AniList's seconds). */
export async function whatsOn({ adult, now }: { adult: boolean; now: number }): Promise<WhatsOn> {
  const d = await gql<{ trending: { media: CardMedia[] }; soon: { airingSchedules: Soon[] } }>(`query($now:Int,$a:Boolean){
  trending: Page(perPage:14){ media(type:ANIME,sort:TRENDING_DESC,isAdult:$a){ ${CARD} } }
  soon: Page(perPage:40){ airingSchedules(airingAt_greater:$now,sort:TIME){ episode airingAt media{ id isAdult popularity episodes title{english romaji} coverImage{medium color} } } }
}`, { now, a: adult ? undefined : false });
  // the schedule can't be asked to leave 18+ out, so it's filtered here; under 8,000 viewers is too obscure to list
  const soon = d.soon.airingSchedules.filter(a => (!a.media.isAdult || adult) && (a.media.popularity ?? 0) > 8000).slice(0, 4);
  return { trending: d.trending.media, soon };
}

/** Explore's filter choices: AniList's genres and tags (Hentai and 18+ tags only with 18+ on), and every tag name
 * AniList knows, for checking what a rider types. */
export interface FilterOptions { genres: string[]; tags: string[]; known: Set<string> }
export async function filterOptions({ adult }: { adult: boolean }): Promise<FilterOptions> {
  const d = await gql<{ GenreCollection: string[]; MediaTagCollection: MediaTag[] }>(`{ GenreCollection MediaTagCollection{ name category isAdult } }`);
  return {
    genres: d.GenreCollection.filter(g => g !== 'Hentai' || adult),
    tags: d.MediaTagCollection.filter(t => !t.isAdult || adult).map(t => t.name),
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
export async function browse(choice: BrowseChoice, { adult, page, fresh }: { adult: boolean; page: number; fresh: boolean }): Promise<{ media: CardMedia[]; pageInfo: PageInfo }> {
  const vars: ReturnType<typeof browseVars> & { not?: number[] } = browseVars(choice, adult);
  if (fresh) vars.not = await seenIds();
  return (await gql<{ Page: { media: CardMedia[]; pageInfo: PageInfo } }>(BROWSE, { ...vars, page })).Page;
}
