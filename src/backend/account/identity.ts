// Who is riding: your AniList profile, asked once per page and kept for the tab.
import type { Rider, User } from '../integrations/anilist/types.js';
import { AniListError, gql } from '../integrations/anilist/gql.js';
import { store } from '../../platform/storage.js';
import { KEY } from './keys.js';
import { account, session, token, username, type Identity } from './session.js';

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
async function whoAmI(who: string): Promise<Rider | null> {
  if (!who) return null;
  try {
    const cached = JSON.parse(store.get(KEY.me, () => sessionStorage) ?? 'null') as { who: string; user: Rider | null } | null;
    if (cached?.who === who) return cached.user;
  } catch {}
  // Identity has its own cache (KEY.me, written only on success). Through the query cache, an empty answer
  // would be replayed for 5 minutes and a retry could never recover.
  const ask = { fresh: true, remember: false };
  let user: Rider | null = null;
  const name = username();
  if (token()) {
    const viewer = (await gql<{ Viewer: User | null }>(`{Viewer{${ME_FIELDS}}}`, {}, ask)).Viewer;
    if (!viewer) throw new Error("AniList didn't send your profile. Try again.");
    user = { ...viewer, canWrite: true };
  } else if (name) {
    const notFound = (e: unknown): never => { throw e instanceof AniListError && e.status === 404 ? new UnknownUser(name) : e; };
    const found = (await gql<{ User: User | null }>(`query($n:String){User(name:$n){${ME_FIELDS}}}`, { n: name }, ask).catch(notFound)).User;
    if (!found) throw new UnknownUser(name);
    user = { ...found, canWrite: false };
  }
  if (account() === who) store.set(KEY.me, JSON.stringify({ who, user }), () => sessionStorage);
  return user;
}
