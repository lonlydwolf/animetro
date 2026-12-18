// Home's side of your list: what you're riding (Watching and Rewatching), what's planned, and what's paused, each
// with the show's episodes, length and next airing, so Home can draw its cards and plan your evening.
import type { Airing, Media, MediaList, MediaListCollection } from '../integrations/anilist/types.js';
import { gql } from '../integrations/anilist/gql.js';
import { identity, type Identity } from '../account/index.js';
import { changes as kept, type Changes } from './unconfirmed.js';
import { ENTRY } from './pending.js';
import { meet } from './show-names.js';
import type { Fields } from './unconfirmed-rules.js';

const M = 'id title{english romaji} episodes duration format status averageScore isAdult coverImage{large color} nextAiringEpisode{episode airingAt}';
/** A list entry as watchingLists() asks for it. */
export type WatchEntry = Pick<MediaList, 'status' | 'progress' | 'updatedAt'> & { media: Omit<Media, 'nextAiringEpisode'> & { nextAiringEpisode?: Airing | null } };
export interface WatchLists { riding: WatchEntry[]; planning: WatchEntry[]; paused: WatchEntry[] }

// Custom lists repeat entries: once each.
const once = (d: MediaListCollection<WatchEntry>): WatchEntry[] => [...new Map(d.lists.flatMap(l => l.entries).map(e => [e.media.id, e])).values()];

// Asked fresh every time: MAL-Sync and other apps update AniList while you watch. Paused: most recently paused first.
// Riding entries carry updatedAt too: Home's Next departure picks the one you watched most recently.
// For an account that can write it is also a fresh read of those entries, as you (Viewer is you), so it settles the
// unconfirmed changes of the shows it lists, without a check of their own. A show it leaves out says nothing (it may be
// Completed or Dropped, which Home doesn't ask for).
export async function watchingLists(riderId: number | undefined, { changes = kept, now = Date.now, identity: who = identity }: { changes?: Changes; now?: () => number; identity?: () => Identity | undefined } = {}): Promise<WatchLists> {
  const as = who(), mine = !!as?.canWrite && as.riderId === riderId;
  if (mine) await changes.refresh(); // which saves other pages still have on their way, before the lists are asked
  const asked = now();
  const d = await gql<Record<keyof WatchLists, MediaListCollection<WatchEntry>> & { Viewer?: { id: number } | null }>(`query($u:Int){ ${mine ? 'Viewer{ id }' : ''}
    riding: MediaListCollection(userId:$u,type:ANIME,status_in:[CURRENT,REPEATING]){ lists{ entries{ status progress updatedAt media{ ${M} } } } }
    planning: MediaListCollection(userId:$u,type:ANIME,status:PLANNING){ lists{ entries{ progress media{ ${M} } } } }
    paused: MediaListCollection(userId:$u,type:ANIME,status:PAUSED,sort:UPDATED_TIME_DESC){ lists{ entries{ progress updatedAt media{ ${M} } } } }
  }`, { u: riderId }, { fresh: true });
  const riding = once(d.riding), planning = once(d.planning), paused = once(d.paused);
  meet([...riding, ...planning, ...paused].map(e => e.media));
  // settles only as the account it was asked as, still signed in now that it answered
  const still = who();
  if (mine && d.Viewer?.id === riderId && still?.account === as.account && still.riderId === riderId) {
    const entry = (e: WatchEntry, status = e.status): [number, Fields] => [e.media.id, { status, progress: e.progress }];
    changes.observe(as.riderId, asked, new Map([...riding.map(e => entry(e)), ...planning.map(e => entry(e, 'PLANNING')), ...paused.map(e => entry(e, 'PAUSED'))]), [], ENTRY, true);
  }
  return { riding, planning, paused: paused.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)) };
}
