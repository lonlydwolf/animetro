// Rapid rating's side of your list: the finished shows you never scored, and saving one score. A score is not a
// status or progress change, so it doesn't go through saveChecked(): the rating page sends scores one after
// another in the background and puts a show back in line if AniList refused its save (src/frontend/rating/rate.ts).
// Like saveChecked(), a score belongs to the account that gave it: it is only ever sent as that account, and one whose
// answer never came is kept as unconfirmed for that account (unconfirmed.ts), never resent.
import type { Media, MediaList, MediaListCollection, ScoreFormat } from '../integrations/anilist/types.js';
import { gql, RateLimited, type GqlOptions, type Variables } from '../integrations/anilist/gql.js';
import { reserve } from '../integrations/anilist/rate-limit.js';
import { identity, type Identity } from '../account/index.js';
import { meet } from './show-names.js';
import { changes as kept, fateOf, type Changes } from './unconfirmed.js';

/** A finished show with no score yet. */
export type Unscored = Pick<MediaList, 'score' | 'updatedAt' | 'completedAt'> & { media: Media };
export interface Unrated<E extends Unscored = Unscored> { scoreFormat: ScoreFormat | null | undefined; shows: E[] }

// When you finished it: AniList's completion date, or (none recorded) when the entry last changed.
export const finishedOn = (e: Pick<Unscored, 'completedAt' | 'updatedAt'>): Date =>
  (e.completedAt?.year ? new Date(e.completedAt.year, (e.completedAt.month || 1) - 1, e.completedAt.day || 1) : new Date((e.updatedAt ?? 0) * 1000));

// Your Completed and Rewatching shows that have no score, most recently finished first, with your score format.
// Asked fresh: a score given elsewhere should take the show off the page. Custom lists repeat entries: once each.
// It is also a fresh read of your scores, as you (Viewer is you): it settles the unconfirmed scores of the shows it
// lists. A show it leaves out says nothing (it may have moved off Completed), so it settles none of those.
export async function unscored<E extends Unscored = Unscored>(riderId: number, { changes = kept, now = Date.now, identity: who = identity }: { changes?: Changes; now?: () => number; identity?: () => Identity | undefined } = {}): Promise<Unrated<E>> {
  await changes.refresh(); // which saves other pages still have on their way, before the list is asked
  const asked = now(), as = who(); // who the request goes out as (gql() reads the token before it awaits anything)
  const d = await gql<{ Viewer: { id?: number; mediaListOptions?: { scoreFormat?: ScoreFormat | null } | null }; list: MediaListCollection<E> }>(`query($u:Int){ Viewer{ id mediaListOptions{ scoreFormat } }
    list: MediaListCollection(userId:$u,type:ANIME,status_in:[COMPLETED,REPEATING]){ lists{ entries{ score updatedAt completedAt{year month day}
      media{ id title{english romaji} format status seasonYear episodes nextAiringEpisode{episode} averageScore genres isAdult coverImage{extraLarge large color} } } } } }`,
  { u: riderId }, { fresh: true });
  // The rider comes from the kept profile, the score goes out as Viewer: never score from someone else's list.
  if (as?.canWrite && d.Viewer.id !== undefined && d.Viewer.id !== riderId) throw new Error('This page has the wrong AniList account. Disconnect on My pass, then log in again.');
  const entries = d.list.lists.flatMap(l => l.entries);
  meet(entries.map(e => e.media));
  // settles only as the account it was asked as, still signed in when it answered
  const still = who();
  if (d.Viewer.id === riderId && as?.canWrite && as.riderId === riderId && still?.account === as.account && still.riderId === riderId) changes.observe(riderId, asked, new Map(entries.map(e => [e.media.id, { score: e.score }])), [], ['score'], true);
  const shows = [...new Map(entries.map(e => [e.media.id, e])).values()]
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
// An error that may come after AniList saved it (no connection back, an answer cut off or unreadable, a 5xx, or an
// answer without the score) rejects with NotConfirmed: the score may or may not be on AniList, it is kept as unconfirmed
// for the account (before: the score the page knew it had, if it knows), and it is never sent again from here. Any other
// error is AniList refusing it: nothing was saved.
export class AccountChanged extends Error {
  constructor() { super('Your AniList login changed, so this score was not saved.'); this.name = 'AccountChanged'; }
}
export class NotConfirmed extends Error {
  constructor(message: string, options?: { cause?: unknown }) { super(message, options); this.name = 'NotConfirmed'; }
}
const SCORE = 'mutation($id:Int,$s:Float){ SaveMediaListEntry(mediaId:$id,score:$s){ id score } }';
const RESENDS = 3; // after a 429, as gql() would
export interface ScoreDeps {
  identity?: () => Identity | undefined;
  room?: (n: number) => Promise<void>;
  query?: <T>(query: string, variables: Variables, options: GqlOptions) => Promise<T>;
  changes?: Changes;
  /** The score AniList had for it as far as the page knows (0: none), or undefined if the page doesn't know. */
  before?: number;
}
export async function saveScore(mediaId: number, score: number, as: Identity | undefined, { identity: who = identity, room = reserve, query = gql, changes = kept, before }: ScoreDeps = {}): Promise<void> {
  const moved = () => { const now = who(); return !as?.canWrite || now?.riderId !== as.riderId || now?.account !== as.account; };
  for (let resends = RESENDS; ; resends--) {
    if (moved()) throw new AccountChanged(); // switched while this waited behind the scores before it
    await room(1);
    if (moved()) throw new AccountChanged(); // switched while waiting for rate-limit room
    // nothing is awaited between the check above and gql() reading the token
    const flight = changes.sending(as, [{ media: mediaId, sent: { score }, before: before == null ? {} : { score: before } }]);
    // the mutation's one answer (read by position: tests/list-writes.test.mjs allows its name once in this file)
    let d: Record<string, { id?: number; score?: number | null } | null> | null | undefined;
    try {
      d = await query<typeof d>(SCORE, { id: mediaId, s: score }, { retry: false, reserved: true });
    } catch (err) {
      const fate = fateOf(err);
      flight.settle(mediaId, fate);
      if (err instanceof RateLimited && resends > 0) continue; // nothing was saved: try again
      if (fate === 'unconfirmed') throw new NotConfirmed(err instanceof Error ? err.message : String(err), { cause: err });
      throw err;
    }
    if (typeof Object.values(d ?? {})[0]?.score !== 'number') { // an answer that doesn't say it saved it
      flight.settle(mediaId, 'unconfirmed');
      throw new NotConfirmed("AniList didn't confirm the score.");
    }
    flight.settle(mediaId, 'saved');
    return;
  }
}
