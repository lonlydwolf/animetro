// What the History screen asks AniList for: your activity feed a page at a time, the days you logged anything, a
// whole year's activity for Year on the rails, which earlier years have any, and your list for the year's lines and
// studios. `adult` reads the rider's 18+ setting.
import { relations } from '../integrations/anilist/media.js';
import type { MediaListCollection } from '../integrations/anilist/types.js';
import { gql } from '../integrations/anilist/gql.js';
import { franchises, type Line, type MapEntry } from '../map/index.js';
import { yearBounds, type Act } from './year.js';

// A page of the activity feed. Activities other than list updates come back as {} (the query only asks ListActivity
// for fields), and a deleted show's activity has no media.
interface Feed { Page: { pageInfo: { hasNextPage: boolean }; activities: (Partial<Act> | null)[] } }
/** A page of activities: the list updates that can be shown, and whether there are older ones. */
export interface ActPage { acts: Act[]; more: boolean }
// a list update we can show: it has its show, and the show isn't 18+ while 18+ is off
const showable = (adult: () => boolean) => (a: Partial<Act> | null): a is Act => !!a?.media && (!a.media.isAdult || adult());
const page = (d: Feed, adult: () => boolean): ActPage => ({ acts: d.Page.activities.filter(showable(adult)), more: d.Page.pageInfo.hasNextPage });

const Q = `query($u:Int,$p:Int){ Page(page:$p,perPage:50){ pageInfo{ hasNextPage }
  activities(userId:$u,type:ANIME_LIST,sort:ID_DESC){ ... on ListActivity{ id status progress createdAt
    media{ id title{english romaji} coverImage{medium color} format episodes duration isAdult } } } } }`;
/** Page `p` (from 1) of the rider's activity feed, newest first, 50 a page. */
export async function activityPage(riderId: number, p: number, { adult }: { adult: () => boolean }): Promise<ActPage> {
  // fresh: MAL-Sync and other apps log new episodes all the time
  return page(await gql<Feed>(Q, { u: riderId, p }, { fresh: true }), adult);
}

/** A day in AniList's activity history: date is midnight UTC, in seconds. */
export interface RideDay { date: number; amount: number }
/** How many updates the rider logged each day, as far back as AniList keeps (about six months). */
export async function rideDays(riderId: number): Promise<RideDay[]> {
  const d = await gql<{ User: { stats: { activityHistory: RideDay[] | null } } }>(`query($u:Int){ User(id:$u){ stats{ activityHistory{ date amount } } } }`, { u: riderId }, { fresh: true });
  return d.User.stats.activityHistory || [];
}

const YQ = `query($u:Int,$p:Int,$a:Int,$b:Int){ Page(page:$p,perPage:50){ pageInfo{ hasNextPage }
  activities(userId:$u,type:ANIME_LIST,sort:ID_DESC,createdAt_greater:$a,createdAt_lesser:$b){ ... on ListActivity{ id status progress createdAt
    media{ id title{english romaji} coverImage{medium color} format episodes duration isAdult } } } } }`;
/** Page `p` of the rider's activity in `year` (the rider's local year), for Year on the rails. */
export async function yearPage(riderId: number, year: number, p: number, { adult }: { adult: () => boolean }): Promise<ActPage> {
  const { from, to } = yearBounds(year);
  // fresh and not remembered: the year lives in the page's memory only, not in the tab's query cache
  return page(await gql<Feed>(YQ, { u: riderId, p, a: from - 1, b: to }, { fresh: true, remember: false }), adult);
}

/** Which of `years` have any activity, in one small request that asks each year for a single activity. */
export async function activeYears(riderId: number, years: number[]): Promise<number[]> {
  if (!years.length) return [];
  const parts = years.map(y => {
    const { from, to } = yearBounds(y);
    return `y${y}: Page(perPage:1){ activities(userId:$u,type:ANIME_LIST,createdAt_greater:${from - 1},createdAt_lesser:${to}){ ... on ListActivity{ id } } }`;
  });
  const d = await gql<Partial<Record<string, { activities?: unknown[] | null } | null>>>(`query($u:Int){ ${parts.join(' ')} }`, { u: riderId }, { fresh: true, remember: false });
  return years.filter(y => d[`y${y}`]?.activities?.length);
}

// the rider's list with what My map's lines read: status and dates, each show's studio, and its franchise neighbours
const LIST_Q = `query($u:Int){ MediaListCollection(userId:$u,type:ANIME){ lists{ entries{ status progress updatedAt completedAt{year month day} startedAt{year month day} media{
    id title{english romaji} format status episodes duration popularity isAdult startDate{year month day} studios(isMain:true){ nodes{ name isAnimationStudio } }
    relations{ edges{ relationType(version:2) node{ id type format status duration popularity isAdult title{english romaji} startDate{year month day} } } } } } } } }`;
/** The rider's list as franchise lines (uncoloured; the screen gives them My map's colours) and its entries, each
 * show once, for Year on the rails. Not remembered in the tab's query cache. */
export async function yearList(riderId: number, { adult }: { adult: () => boolean }): Promise<{ lines: Line[]; entries: MapEntry[] }> {
  const d = await gql<{ MediaListCollection: MediaListCollection<MapEntry> }>(LIST_Q, { u: riderId }, { remember: false });
  // 18+ titles (and 18+ neighbouring stops) stay out unless 18+ is on, as on My map
  const keep = (m: { isAdult?: boolean | null }) => !m.isAdult || adult();
  const entries: MapEntry[] = [...new Map(d.MediaListCollection.lists.flatMap(l => l.entries).map(e => [e.media.id, e])).values()]
    .filter(e => keep(e.media))
    .map(e => ({ ...e, media: { ...e.media, relations: { edges: relations(e.media).filter(x => keep(x.node)) } } }));
  return { lines: franchises(entries), entries };
}
