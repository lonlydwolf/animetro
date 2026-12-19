// What My map asks AniList for: a rider's whole list with each show's franchise neighbours (yours, or a friend's for
// Shared carriage), a friend's account by name, and the cards for the shows you'd ride together.
import type { CardMedia, MediaListCollection, ScoreFormat, User } from '../integrations/anilist/types.js';
import { gql } from '../integrations/anilist/gql.js';
import { CARD } from '../integrations/anilist/media.js';
import type { RiderEntry } from './carriage.js';

// The same question for you and your friend: the whole list with each show's franchise neighbours, scores on
// AniList's 100-point scale whatever format the rider uses, and that format. Tag names, on each show and neighbour,
// because the train services read them as the line page does (a chibi extra, a finale special: chainRole(), service()).
const LIST = `query($u:Int){ User(id:$u){ mediaListOptions{ scoreFormat } } MediaListCollection(userId:$u,type:ANIME){ lists{ entries{ status progress score(format:POINT_100) updatedAt completedAt{year month day} startedAt{year month day} media{
    id title{english romaji} format status episodes duration popularity averageScore isAdult tags{ name } startDate{year month day} studios(isMain:true){ nodes{ name isAnimationStudio } }
    relations{ edges{ relationType(version:2) node{ id type format status duration popularity isAdult tags{ name } title{english romaji} startDate{year month day} } } } } } } } }`;
interface ListData { User: { mediaListOptions?: { scoreFormat?: ScoreFormat | null } | null } | null; MediaListCollection: MediaListCollection<RiderEntry> | null }

/** A rider's list for the map. entries is null when AniList didn't send it (a private list answers that way). */
export interface MapList { entries: RiderEntry[] | null; format: ScoreFormat | null | undefined }
// friend: true for a friend's list. Nothing of theirs is kept, not even in this tab's cache, and AniList refusing it
// (401, Invalid token) is that list failing, not your login expiring (see gql()'s foreign). AniList's errors (a private
// list, an unknown user, a refusal) are thrown as they come, for the page to explain.
export async function mapList(riderId: number, { friend = false }: { friend?: boolean } = {}): Promise<MapList> {
  const d = await gql<ListData>(LIST, { u: riderId }, friend ? { remember: false, foreign: true } : {});
  return { entries: d.MediaListCollection ? d.MediaListCollection.lists.flatMap(l => l.entries) : null, format: d.User?.mediaListOptions?.scoreFormat };
}

// The AniList account called `name`, or null. Never cached: a friend lives only in the page's address. A refusal is about
// them, not your login, as for their list.
export const findRider = async (name: string): Promise<User | null> =>
  (await gql<{ User: User | null }>(`query($n:String){ User(name:$n){ id name avatar{large} } }`, { n: name }, { remember: false, foreign: true })).User;

// Cards for these shows, in the order given (ids AniList doesn't return are left out). Never cached either.
export async function showCards(ids: number[]): Promise<CardMedia[]> {
  const d = await gql<{ Page: { media: CardMedia[] } }>(`query($ids:[Int]){ Page(perPage:50){ media(id_in:$ids,type:ANIME){ ${CARD} } } }`, { ids }, { remember: false });
  const by = new Map(d.Page.media.map(m => [m.id, m]));
  return ids.map(id => by.get(id)).filter((m): m is CardMedia => !!m);
}
