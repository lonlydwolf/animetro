// Your list as a page shows it beside other shows: the badge on a card, and which shows are new to you.
import type { MediaList, MediaListCollection, MediaListStatus } from '../integrations/anilist/types.js';
import { gql } from '../integrations/anilist/gql.js';
import { me } from '../account/index.js';

// Map of mediaId -> {status, progress, score} for the current rider, in one request.
// Best effort, like the lookup itself: if who you are can't be read, cards just show no list badges.
export type ListBadge = Required<Pick<MediaList, 'mediaId' | 'status' | 'progress' | 'score' | 'updatedAt'>>;
export async function listStatus(ids: number[]): Promise<Map<number, ListBadge>> {
  const user = await me().catch(() => null);
  const out = new Map<number, ListBadge>();
  if (!user || !ids.length) return out;
  const pages = Math.ceil(ids.length / 50);
  const parts = Array.from({ length: pages }, (_, i) =>
    `p${i}: Page(page:${i + 1},perPage:50){ mediaList(userId:$u,type:ANIME,mediaId_in:$ids){ mediaId status progress score updatedAt } }`);
  type Pages = Record<string, { mediaList: (ListBadge | null)[] | null } | null>; // a page or an entry can be null
  const d = await gql<Pages>(`query($u:Int,$ids:[Int]){ ${parts.join(' ')} }`, { u: user.id, ids }).catch((): Pages => ({}));
  Object.values(d).forEach(p => p?.mediaList?.forEach(e => { if (e) out.set(e.mediaId, e); }));
  return out;
}

// Every title on the rider's list as Map(mediaId -> status). One request, kept in memory for this page only.
// If it can't be read it rejects and is asked again next time: an empty Map would quietly tell "new to me"
// that you've seen nothing.
// a status can be null: AniList's MediaList.status is nullable (the entry is there, its status isn't known)
let listPromise: Promise<Map<number, MediaListStatus | null>> | null | undefined;
export function myList(): Promise<Map<number, MediaListStatus | null>> {
  if (!listPromise) {
    const p = (listPromise = me().then(async user => {
      if (!user) return new Map<number, MediaListStatus | null>();
      type Entry = { mediaId: number; status: MediaListStatus | null };
      const d = await gql<{ MediaListCollection: MediaListCollection<Entry> }>(`query($u:Int){ MediaListCollection(userId:$u,type:ANIME){ lists{ entries{ mediaId status } } } }`, { u: user.id });
      return new Map(d.MediaListCollection.lists.flatMap(l => l.entries).map(e => [e.mediaId, e.status]));
    }));
    p.catch(() => { if (listPromise === p) listPromise = null; });
  }
  return listPromise;
}
// "Seen" = anything you've started, finished or given up on. Planning still counts as new.
export const seenIds = async (): Promise<number[]> => [...(await myList())].filter(([, s]) => s !== 'PLANNING').map(([id]) => id);
