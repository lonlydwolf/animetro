// Your AniList list, as a backup reads it: every entry's status, progress and score.
import type { MediaListCollection } from '../integrations/anilist/types.js';
import { gql } from '../integrations/anilist/gql.js';
import type { SyncEntry } from './plan.js';

export async function backupList(riderId: number): Promise<SyncEntry[]> {
  // fresh: skip the 5-minute cache so the backup reflects AniList right now
  const d = await gql<{ MediaListCollection: MediaListCollection<SyncEntry> }>(`query($u:Int){ MediaListCollection(userId:$u,type:ANIME){ lists{ entries{
    status progress score(format:POINT_10_DECIMAL) media{ id idMal episodes title{ romaji english } } } } } }`, { u: riderId }, { fresh: true });
  const byId = new Map<number, SyncEntry>();
  for (const e of d.MediaListCollection.lists.flatMap(l => l.entries)) byId.set(e.media.id, e); // custom lists repeat entries
  return [...byId.values()];
}
