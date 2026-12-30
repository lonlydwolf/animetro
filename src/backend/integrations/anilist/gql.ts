// Every request to AniList goes through gql(): what it may answer from the cache, when it waits, whose token it carries,
// and what an error means. Only backend features call it.
import type { GqlError } from './types.js';
import { cache, digest, saves } from './cache.js';
import { gate, track, waitUntil } from './rate-limit.js';
import { account, logout, session, token, username } from '../../account/session.js';

const API = 'https://graphql.anilist.co';
const RETRIES = 3; // resends after a 429

// Your token only goes with questions about you (your lists, stats, saving). Public lookups go out
// anonymous: a logged-in request makes AniList apply your account's "18+ content" setting and hide
// adult titles, and Animetro's own 18+ switch should decide that instead.
// mediaListEntry and isFavourite are Media fields AniList answers for whoever is asking, so they count too.
const PERSONAL = /\b(Viewer|mutation|mediaList|mediaListEntry|MediaList|MediaListCollection|User|isFavourite)\b/;
// Answers a list change can make stale: anything personal, plus public views of someone's list or
// activity (by userId), which change when you save even though they need no token.
const LIST_BOUND = /\b(userId|userName|activities|ListActivity)\b/;

// A request sent with { retry: false } that AniList is rate-limiting: refused (429), or a pause is on.
// Nothing was sent or nothing was done, so it's safe to check again and resend later.
export class RateLimited extends Error {
  readonly status = 429;
  constructor() { super("AniList is busy right now. Try again in a moment."); this.name = 'RateLimited'; }
}

// An error AniList answered with (its GraphQL errors[0]), carrying the HTTP-like status it gave, such as 404, and
// statuses: the one each of its errors gave, so a caller can tell "refused, all of it" (every one a 4xx) from a failure.
export class AniListError extends Error {
  readonly status: number | undefined;
  readonly statuses: readonly (number | undefined)[];
  constructor(message: string, status?: number, statuses: readonly (number | undefined)[] = [status]) {
    super(message); this.name = 'AniListError'; this.status = status; this.statuses = statuses;
  }
}

// A request that never left this page, so it can't have done anything.
export class NotSent extends Error {
  constructor(message: string) { super(message); this.name = 'NotSent'; }
}

export type Variables = Record<string, unknown>;
export interface GqlOptions {
  fresh?: boolean;
  remember?: boolean;
  retry?: boolean;
  reserved?: boolean;
  foreign?: boolean;
  tries?: number;
}
interface GqlResponse<T> { data?: T | null; errors?: GqlError[] }

// fresh: don't answer from the cache. remember: false = don't put the answer in it either.
// reserved: its room was booked with reserve(), so it doesn't wait for running low (a 429 pause still applies).
// retry: false = one attempt, now: no waiting out a rate-limit pause first and no resend after a 429 (both throw
// RateLimited instead). For a save that was checked just before it goes out: a resend after the wait would act on
// a check that may no longer hold (another account signed in, or the list changed meanwhile).
// foreign: a question about another rider (Shared carriage's friend: their account or their list). AniList refusing it
// says nothing about your login, so a 401 or "Invalid token" in its answer is thrown as an AniListError, even next to
// data, and never signs you out. Nothing asks AniList about your login then: your next question of your own finds out.
// T is the shape of `data` the query asks for. AniList's answer isn't checked against it at runtime: the query and
// its T are written together, so keep them in step.
export async function gql<T>(query: string, variables: Variables = {}, { fresh = false, remember = true, retry = true, reserved = false, foreign = false, tries = RETRIES }: GqlOptions = {}): Promise<T> {
  const mutation = /^\s*mutation/.test(query);
  const personal = PERSONAL.test(query);
  const listBound = personal || LIST_BOUND.test(query);
  const key = (listBound ? 'p.' : '') + digest(query + JSON.stringify(variables) + (personal ? token() || username() || '' : ''));
  const hit = !mutation && !fresh && cache.get(key);
  if (hit) return hit as T;
  if (mutation && session.madeFor !== undefined && session.madeFor !== account()) { // see the storage listener in session.ts
    location.reload();
    throw new NotSent('Your AniList login changed in another tab. Reloading…');
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
  const sent = personal ? token() : null; // the login this request carries, if any
  if (sent) headers['Authorization'] = 'Bearer ' + sent;
  // with retry: false, one look, and then it goes out: another tab may be refused at any moment, and must not make it wait
  if (retry) await gate(!reserved);
  else if (Date.now() < waitUntil(!reserved)) throw new RateLimited();
  // A save may change your list from here on, whatever becomes of its answer (see saves in cache.ts). An answer about
  // your list is kept only if no save overlapped its question.
  if (mutation) saves.sent();
  const asked = saves.mark();
  let res: Response;
  let json: GqlResponse<T> = {};
  try {
    try {
      res = await fetch(API, { method: 'POST', headers, body: JSON.stringify({ query, variables }) });
    } catch {
      throw new Error("Couldn't reach AniList. Check your connection and try again.");
    }
    track(res);
    if (res.status !== 429) json = await (res.json() as Promise<GqlResponse<T>>).catch((): GqlResponse<T> => ({}));
  } finally {
    if (mutation) saves.ended();
  }
  if (res.status === 429) { // track() set the pause; the retry's own gate() waits it out, so waits never stack
    if (!retry) throw new RateLimited();
    if (tries > 0) return gql<T>(query, variables, { fresh, remember, reserved, foreign, tries: tries - 1 });
    throw new Error('AniList is turning requests away right now. Wait a minute and try again.');
  }
  const refused = json.errors?.find(e => e.status === 401 || /invalid token/i.test(e.message));
  if (refused && foreign) throw new AniListError(refused.message, refused.status, json.errors?.map(e => e.status));
  // A refusal can only be about the login this request carried. Sign out only if it carried one, and that exact login is
  // still the one signed in now that the answer is here, after every wait: one sent before another account (or a
  // username) took over, or with no login at all, must not clear what is saved now.
  if (refused && sent && sent === token()) {
    logout();
    location.reload();
  }
  const empty = !json.data || Object.values(json.data).every(v => v == null);
  const first = json.errors?.[0];
  if (first && empty) throw new AniListError(first.message, first.status, json.errors?.map(e => e.status));
  if (!json.data) throw new Error('AniList returned an empty response.');
  if (!mutation && !json.errors && remember && (!listBound || saves.quiet(asked))) cache.set(key, json.data);
  return json.data;
}
