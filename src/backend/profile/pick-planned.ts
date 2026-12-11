// Tonight's ride on My pass: one random show from the rider's Planning list that this viewer may see.
import type { Media } from '../integrations/anilist/types.js';
import { gql } from '../integrations/anilist/gql.js';
import { CARD } from '../integrations/anilist/media.js';

// adult(): 18+ titles are on. planned: how many shows the Planning list holds (Profile.planned), to know how many pages there are.
// Pages of 50 in random order, then a random show from the first page that has one we can show.
// (A page can hold only 18+ titles while 18+ is off.) At most 8 pages, to stay inside AniList's rate limit.
// Rejects with a message the rider can read when there is nothing to pick.
export async function pickPlanned(riderId: number, planned: number, { adult }: { adult: () => boolean }): Promise<Media> {
  const pages = Array.from({ length: Math.max(1, Math.ceil(planned / 50)) }, (_, i) => i + 1).sort(() => Math.random() - .5).slice(0, 8);
  let seen = 0;
  for (const p of pages) {
    const d = await gql<{ Page: { mediaList: { media: Media }[] } }>(`query($u:Int,$p:Int){ Page(page:$p,perPage:50){ mediaList(userId:$u,type:ANIME,status:PLANNING){ media{ ${CARD} } } } }`, { u: riderId, p });
    seen += d.Page.mediaList.length;
    const ok = d.Page.mediaList.filter(x => !x.media.isAdult || adult());
    const m = ok[Math.floor(Math.random() * ok.length)]?.media;
    if (m) return m;
  }
  throw new Error(seen ? 'Everything left on your Planning list is 18+, which is hidden. Turn 18+ on to include it.' : 'Your Planning list is empty. Add a few shows first.');
}
