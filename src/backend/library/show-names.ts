// What shows are called, for a page that only knows their ids: unconfirmed changes keep no title (unconfirmed.ts).
import type { Media } from '../integrations/anilist/types.js';
import { cache } from '../integrations/anilist/cache.js';
import { gql } from '../integrations/anilist/gql.js';

export type ShowName = Pick<Media, 'id' | 'title' | 'isAdult'>;
const key = (id: number): string => `name.${id}`;
// the shows of the lists this page loaded, in its memory only
const met = new Map<number, ShowName>();
/** Notes what shows are called, from an answer that has them anyway. */
export const meet = (shows: readonly ShowName[]): void => { for (const m of shows) met.set(m.id, m); };
/** A show's name if this page or tab has it already (meet(), showNames()); asks for nothing. */
export const knownName = (id: number): ShowName | undefined => met.get(id) ?? (cache.get(key(id)) as ShowName | null) ?? undefined;
/**
 * The shows' names by id: public, sent without your login, 50 to a request, and each kept in this tab like any public
 * answer, so only the ones it doesn't have are asked for. Best effort: one attempt that never waits out a rate limit or
 * is sent again. A show AniList doesn't name, or whose request failed, is left out.
 */
export async function showNames(ids: readonly number[]): Promise<Map<number, ShowName>> {
  const out = new Map<number, ShowName>(), ask: number[] = [];
  for (const id of new Set(ids)) {
    const had = cache.get(key(id)) as ShowName | null;
    if (had) out.set(id, had); else ask.push(id);
  }
  for (let i = 0; i < ask.length; i += 50) {
    const d = await gql<{ Page: { media: (ShowName | null)[] | null } | null }>('query($ids:[Int]){ Page(perPage:50){ media(id_in:$ids,type:ANIME){ id title{english romaji} isAdult } } }',
      { ids: ask.slice(i, i + 50) }, { retry: false, remember: false }).catch(() => null);
    d?.Page?.media?.forEach(m => { if (m) { out.set(m.id, m); cache.set(key(m.id), m); } });
  }
  return out;
}
