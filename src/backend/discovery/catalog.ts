// What the browsing screens ask AniList for: Search's trending shows and popular episodes about to air, Explore's
// filter choices and result pages, and the gacha's random pulls. The filters' rules are filters.ts.
import type { Airing, CardMedia, Media } from '../../anilist.js';
import { gql, CARD } from '../../api.js';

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
