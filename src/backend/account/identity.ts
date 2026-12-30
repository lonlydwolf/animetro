// Who is riding: your AniList profile, kept in this browser and asked again once per tab.
import type { Rider, User } from '../integrations/anilist/types.js';
import { AniListError, gql } from '../integrations/anilist/gql.js';
import { digest } from '../integrations/anilist/cache.js';
import { store } from '../../platform/storage.js';
import { KEY } from './keys.js';
import { account, forgetProfile, session, token, username, type Identity } from './session.js';

const ME_FIELDS = 'id name avatar{large} bannerImage siteUrl options{profileColor}';
// The saved username has no AniList account (AniList answered 404). Its own type so a page can tell
// "that user doesn't exist" apart from "couldn't reach AniList"; the message already says which name.
export class UnknownUser extends Error {
  readonly username: string;
  constructor(name: string) { super(`No AniList user called "${name}".`); this.name = 'UnknownUser'; this.username = name; }
}

// null only means nobody is logged in (no token, no username). Anything else that stops us knowing who you
// are (offline, AniList down, an unknown username) rejects, so pages show the error rather than the
// "Connect AniList" screen. A rejection isn't remembered: the next call asks again.
export function me(): Promise<Rider | null> {
  if (!session.me) {
    const who = (session.madeFor = account()), p = (session.me = whoAmI(who));
    p.then(u => { if (session.me === p) session.identity = Object.freeze({ riderId: u?.id ?? null, canWrite: !!u?.canWrite, account: who }); },
      () => { if (session.me === p) session.me = null; });
  }
  return session.me;
}
// Who this page acts for, right now, without waiting: { riderId, canWrite, account } from the identity me() resolved
// (account: a fingerprint of the token, or the username; riderId null if nobody is), or undefined if me() hasn't resolved or the signed-in
// account is no longer the one it resolved for.
export const identity = (): Identity | undefined => (session.identity && session.identity.account === account() ? session.identity : undefined);

// ---- the profile, kept in this browser between visits --------------------------------------------------------------
// The tab keeps it, so its pages don't each ask (sessionStorage), and the browser keeps it for the next visit
// (localStorage), so a page can start with it instead of waiting for AniList. Its `seal` is a fingerprint of the login
// it was read with and all that is kept: another login's, a damaged or an edited one is deleted and asked again.
const FRESH = 5 * 60_000, KEEP = 30 * 86_400_000, tab = () => sessionStorage;
const seal = (who: string, user: unknown, at: unknown): string => digest(JSON.stringify([ME_FIELDS, who, user, at]));
const text = (x: unknown): boolean => x == null || typeof x === 'string';
const group = (x: unknown): boolean => x == null || (typeof x === 'object' && !Array.isArray(x));
// The shape ME_FIELDS asks for, any of it but the ID and name null. The seal alone would pass a malformed answer.
const whole = (u: User): boolean => Number.isSafeInteger(u.id) && u.id > 0 && !!u.name && text(u.name) && text(u.bannerImage) && text(u.siteUrl)
  && group(u.avatar) && text(u.avatar?.large) && group(u.options) && text(u.options?.profileColor);
function kept(who: string, area?: () => Storage): { user: User; age: number } | null {
  const raw = store.get(KEY.me, area);
  if (raw === null) return null;
  try {
    const { user, at, seal: sealed } = JSON.parse(raw) as { user: User; at: number; seal: string }, age = Math.abs(Date.now() - at); // ahead: the clock was set back
    if (who && typeof at === 'number' && sealed === seal(who, user, at) && whole(user) && age < KEEP) return { user, age };
  } catch { /* damaged */ }
  store.set(KEY.me, null, area);
  return null;
}
kept(account()); // as a page starts, so one a closing page couldn't delete, or a late answer in another tab put back, goes

async function whoAmI(who: string): Promise<Rider | null> {
  if (!who) return null;
  const canWrite = !!token(), login = session.login; // from the login, never from what is kept
  let had = kept(who, tab);
  // The browser's is shown at once and asked again behind it, for the next page: once per tab, as a new tab always has.
  if (!had && (had = kept(who)) && had.age >= FRESH) {
    ask(who).catch((e: unknown) => { if (e instanceof UnknownUser && account() === who && session.login === login) forgetProfile(); }); // else the next page tries
  }
  return { ...(had?.user ?? await ask(who)), canWrite };
}
async function ask(who: string): Promise<User> {
  // Through the query cache, an empty answer would be replayed for 5 minutes and a retry could never recover.
  const options = { fresh: true, remember: false };
  let user: User | null;
  const name = username(), login = session.login;
  if (token()) {
    user = (await gql<{ Viewer: User | null }>(`{Viewer{${ME_FIELDS}}}`, {}, options)).Viewer;
    if (!user) throw new Error("AniList didn't send your profile. Try again.");
  } else {
    const notFound = (e: unknown): never => { throw e instanceof AniListError && e.status === 404 ? new UnknownUser(name!) : e; };
    user = (await gql<{ User: User | null }>(`query($n:String){User(name:$n){${ME_FIELDS}}}`, { n: name }, options).catch(notFound)).User;
    if (!user) throw new UnknownUser(name!); // `who` isn't empty, so without a token there is a name
  }
  if (whole(user) && account() === who && session.login === login) { // not signed out meanwhile, nor in again, as someone else or the same
    const at = Date.now(), copy = JSON.stringify({ user, at, seal: seal(who, user, at) });
    store.set(KEY.me, copy);
    store.set(KEY.me, copy, tab);
  }
  return user;
}
