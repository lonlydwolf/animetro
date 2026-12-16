// Rapid rating's side of your list: the finished shows you never scored, and saving one score. A score is not a
// status or progress change, so it doesn't go through saveChecked(): the rating page sends scores one after
// another in the background and puts a show back in line if its save fails (src/frontend/rating/rate.ts).
// Like saveChecked(), a score belongs to the account that gave it: it is only ever sent as that account.
import type { Media, MediaList, MediaListCollection, ScoreFormat } from '../integrations/anilist/types.js';
import { gql, RateLimited, type GqlOptions, type Variables } from '../integrations/anilist/gql.js';
import { reserve } from '../integrations/anilist/rate-limit.js';
import { identity, type Identity } from '../account/index.js';

/** A finished show with no score yet. */
export type Unscored = Pick<MediaList, 'score' | 'updatedAt' | 'completedAt'> & { media: Media };
export interface Unrated<E extends Unscored = Unscored> { scoreFormat: ScoreFormat | null | undefined; shows: E[] }

// When you finished it: AniList's completion date, or (none recorded) when the entry last changed.
export const finishedOn = (e: Pick<Unscored, 'completedAt' | 'updatedAt'>): Date =>
  (e.completedAt?.year ? new Date(e.completedAt.year, (e.completedAt.month || 1) - 1, e.completedAt.day || 1) : new Date((e.updatedAt ?? 0) * 1000));

// Your Completed and Rewatching shows that have no score, most recently finished first, with your score format.
// Asked fresh: a score given elsewhere should take the show off the page. Custom lists repeat entries: once each.
export async function unscored<E extends Unscored = Unscored>(riderId: number): Promise<Unrated<E>> {
  const d = await gql<{ Viewer: { mediaListOptions?: { scoreFormat?: ScoreFormat | null } | null }; list: MediaListCollection<E> }>(`query($u:Int){ Viewer{ mediaListOptions{ scoreFormat } }
    list: MediaListCollection(userId:$u,type:ANIME,status_in:[COMPLETED,REPEATING]){ lists{ entries{ score updatedAt completedAt{year month day}
      media{ id title{english romaji} format seasonYear episodes averageScore genres isAdult coverImage{extraLarge large color} } } } } }`,
  { u: riderId }, { fresh: true });
  const shows = [...new Map(d.list.lists.flatMap(l => l.entries).map(e => [e.media.id, e])).values()]
    .filter(e => !e.score).sort((a, b) => finishedOn(b).getTime() - finishedOn(a).getTime()); // freshest memories first
  return { scoreFormat: d.Viewer.mediaListOptions?.scoreFormat, shows };
}

// ---- saving one score (0 = no score on AniList) -----------------------------------------------------------------
// A score is given as an account (`as`: identity() read when the key was pressed) and may wait a while before it goes
// out: behind the scores before it, and for rate-limit room. Another tab can sign in as someone else or sign out
// meanwhile, and gql() would then send it with the new token. So who is signed in is checked again after every wait,
// and last right before it's sent, with nothing awaited in between (gql() reads the token before its first await).
// Sent once, now ({ retry: false }): a 429 comes back here, waits for room again and is checked again before the
// resend. An account that changed (or no identity to begin with) rejects with AccountChanged and sends nothing.
export class AccountChanged extends Error {
  constructor() { super('Your AniList login changed, so this score was not saved.'); this.name = 'AccountChanged'; }
}
const SCORE = 'mutation($id:Int,$s:Float){ SaveMediaListEntry(mediaId:$id,score:$s){ id score } }';
const RESENDS = 3; // after a 429, as gql() would
export interface ScoreDeps {
  identity?: () => Identity | undefined;
  room?: (n: number) => Promise<void>;
  query?: <T>(query: string, variables: Variables, options: GqlOptions) => Promise<T>;
}
export async function saveScore(mediaId: number, score: number, as: Identity | undefined, { identity: who = identity, room = reserve, query = gql }: ScoreDeps = {}): Promise<void> {
  const moved = () => { const now = who(); return !as?.canWrite || now?.riderId !== as.riderId || now?.account !== as.account; };
  for (let resends = RESENDS; ; resends--) {
    if (moved()) throw new AccountChanged(); // switched while this waited behind the scores before it
    await room(1);
    if (moved()) throw new AccountChanged(); // switched while waiting for rate-limit room
    try {
      await query<{ SaveMediaListEntry: { id: number; score: number } }>(SCORE, { id: mediaId, s: score }, { retry: false, reserved: true });
      return;
    } catch (err) {
      if (!(err instanceof RateLimited) || resends <= 0) throw err; // nothing was saved for a RateLimited: try again
    }
  }
}
