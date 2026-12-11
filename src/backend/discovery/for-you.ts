// What For you asks AniList for: everything about you in one request, then the shows on your taste tags and the
// sequels you skipped in a second. The ranking is picks.ts.
import { gql } from '../integrations/anilist/gql.js';
import { myList } from '../library/index.js';
import { CARD } from '../integrations/anilist/media.js';
import { taste } from './taste.js';
import { askedTags, pickSections, sequelsAfter, type Found, type Picks, type YouAnswer } from './picks.js';

const MEDIA = `${CARD} tags{name rank category}`;

/** For you's sections for the signed-in rider (`riderId`), with 18+ shows only when `adult` is on. */
export async function forYou(riderId: number, { adult }: { adult: () => boolean }): Promise<Picks> {
  // 1 request for everything about you, plus your list as an id -> status map.
  const [d, list] = await Promise.all([gql<YouAnswer>(`query($u:Int){
    User(id:$u){ statistics{ anime{ count meanScore genres(limit:30,sort:COUNT_DESC){ genre count meanScore } tags(limit:60,sort:COUNT_DESC){ count meanScore tag{ name category } } } } }
    loved: Page(perPage:10){ mediaList(userId:$u,type:ANIME,status:COMPLETED,sort:[SCORE_DESC,UPDATED_TIME_DESC]){ score media{ id title{english romaji}
      recommendations(perPage:10,sort:RATING_DESC){ nodes{ rating mediaRecommendation{ ${MEDIA} } } } } } }
    done: MediaListCollection(userId:$u,type:ANIME,status:COMPLETED){ lists{ entries{ media{ id title{english romaji}
      relations{ edges{ relationType(version:2) node{ id type status format } } } } } } }
    plan: MediaListCollection(userId:$u,type:ANIME,status:PLANNING){ lists{ entries{ media{ ${MEDIA} } } } }
  }`, { u: riderId }), myList()]);

  const t = taste(d.User.statistics.anime);
  const after = sequelsAfter(d.done, list);
  const T = askedTags(t);
  const ids = [...after.keys()].slice(0, 50);
  const per = (alias: string, extra: string) => T.map((_, i) => `${alias}${i}: Page(perPage:30){ media(type:ANIME,tag:$t${i},id_not_in:$not,isAdult:$adult,${extra},sort:SCORE_DESC){ ${MEDIA} relations{ edges{ relationType(version:2) } } } }`).join('\n');
  // unused GraphQL variables are an error, so only declare the tag ones when there are tags
  const e = await gql<Found>(`query($ids:[Int]${T.length ? ',$not:[Int],$adult:Boolean' : ''}${T.map((_, i) => `,$t${i}:String`).join('')}){
    ${per('line', 'popularity_greater:15000')}
    ${per('gem', 'popularity_greater:1000,popularity_lesser:15000,averageScore_greater:70')}
    next: Page(perPage:50){ media(id_in:$ids,type:ANIME){ ${MEDIA} } }
  }`, { not: [...list.keys()], ids: ids.length ? ids : [0], adult: adult() ? undefined : false, ...Object.fromEntries(T.map((k, i) => [`t${i}`, k])) });
  // ids:[0] because id_in:[] would mean "no filter"
  return pickSections(d, e, t, list, after, { adult: adult() });
}
