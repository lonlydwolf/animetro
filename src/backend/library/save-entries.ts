// The save behind saveChecked() (checked-save.ts), and the only request that writes a status or progress to your list.
// Nothing else may call it: tests/list-writes.test.mjs checks.
import type { MediaList, MediaListStatus } from '../integrations/anilist/types.js';
import { gql, type GqlOptions } from '../integrations/anilist/gql.js';

// A batch save that AniList only partly made: saved lists the media ids that went through.
export class PartialSave extends Error {
  readonly saved: number[];
  constructor(message: string, saved: number[]) { super(message); this.name = 'PartialSave'; this.saved = saved; }
}

// Save many entries in one request using aliased mutations. { retry: false } and { reserved: true } as for gql().
export interface EntryChange { mediaId: number | string; status?: MediaListStatus | null; progress?: number | null }
export type Saved = Pick<MediaList, 'mediaId' | 'status' | 'progress' | 'updatedAt'>;
export async function saveEntries(entries: EntryChange[], { retry = true, reserved = false }: Pick<GqlOptions, 'retry' | 'reserved'> = {}): Promise<Record<string, Saved | null> | undefined> {
  if (!entries.length) return undefined;
  const body = entries.map((e, i) =>
    `m${i}: SaveMediaListEntry(mediaId:${+e.mediaId}${e.status ? `,status:${e.status}` : ''}${e.progress != null ? `,progress:${+e.progress}` : ''}){ mediaId status progress updatedAt }`);
  const d = await gql<Record<string, Saved | null>>(`mutation{ ${body.join(' ')} }`, {}, { retry, reserved });
  // AniList answers a batch with the entries it saved plus an error for the rest; don't call that a success
  const saved = entries.filter((_, i) => d[`m${i}`]).map(e => +e.mediaId);
  if (saved.length < entries.length) {
    throw new PartialSave(saved.length
      ? `Saved ${saved.length} of ${entries.length}. The rest didn't go through; try again.`
      : "AniList didn't save that. Try again.", saved);
  }
  return d;
}
