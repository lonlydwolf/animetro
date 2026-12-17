// What shows are called, for a page that only knows their ids: unconfirmed changes keep no title (unconfirmed.ts).
import type { Media } from '../integrations/anilist/types.js';
import { gql } from '../integrations/anilist/gql.js';

export type ShowName = Pick<Media, 'id' | 'title' | 'isAdult'>;
/**
 * The shows' names by id, 50 to a request: public, sent without your login, and kept for the tab like any public answer.
 * Best effort: a show AniList doesn't name, or a request that fails, is left out.
 */
export async function showNames(ids: readonly number[]): Promise<Map<number, ShowName>> {
  const sorted = [...new Set(ids)].sort((a, b) => a - b), out = new Map<number, ShowName>(); // sorted: the same question is the same answer
  for (let i = 0; i < sorted.length; i += 50) {
    const d = await gql<{ Page: { media: (ShowName | null)[] | null } | null }>('query($ids:[Int]){ Page(perPage:50){ media(id_in:$ids,type:ANIME){ id title{english romaji} isAdult } } }', { ids: sorted.slice(i, i + 50) }).catch(() => null);
    d?.Page?.media?.forEach(m => { if (m) out.set(m.id, m); });
  }
  return out;
}
