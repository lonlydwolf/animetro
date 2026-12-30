// Whose session this is: the saved token or username, and what this page has made of it. No requests, so gql.ts can use
// it: gql() needs the token, and identity.ts needs gql().
import './login.js'; // first: a token in the address has to be taken in before anything here reads it
import type { Rider } from '../integrations/anilist/types.js';
import { cache, digest } from '../integrations/anilist/cache.js';
import { isLocal, store } from '../../platform/storage.js';
import { KEY } from './keys.js';

export const token = () => store.get(KEY.token);
export const username = () => store.get(KEY.user);

// Who this page acts for: see identity().
export interface Identity { readonly riderId: number | null; readonly canWrite: boolean; readonly account: string }

// The cached profile is stamped with the account it belongs to: a fingerprint of the token (never the token
// itself) or the username. Log in as someone else and the stamp no longer matches, so it's fetched again.
export const account = (): string => { const t = token(), u = username(); return t ? 't:' + digest(t) : u ? 'u:' + u : ''; };

// What this page has worked out so far. identity.ts fills it in; a logout or another account empties it.
export const session: {
  me?: Promise<Rider | null> | null; // me()'s answer, kept for the page
  madeFor?: string; // the account this page's identity (and so its list and save buttons) was built for
  identity?: Identity; // what me() last resolved to, as identity() hands it out
  login: number; // moves with every login and logout, so an answer asked for before one isn't kept after it
} = { login: 0 };
const forget = (): void => { session.me = session.madeFor = session.identity = undefined; session.login++; };
/** Deletes the kept profile (identity.ts), the browser's and this tab's: the next page asks AniList. */
export const forgetProfile = (): void => { store.set(KEY.me, null); store.set(KEY.me, null, () => sessionStorage); };

// Another tab logged in, logged out or switched account. Everything on this page (name, list, save buttons)
// belongs to the old account while saves would go out under the new token, so start over.
// (gql refuses a save in the moment before this event arrives.)
addEventListener('storage', e => {
  if (!isLocal(e) || (e.key !== null && e.key !== KEY.token && e.key !== KEY.user)) return;
  store.set(KEY.me, null, () => sessionStorage); // the kept profile is the other tab's by now; if not, the reload finds out
  forget();
  location.reload();
});

export function useUsername(name: string): void {
  store.set(KEY.user, name.trim());
  store.set(KEY.token, null);
  forgetProfile();
  forget();
}
export function logout(): void {
  [KEY.token, KEY.user].forEach(k => store.set(k, null));
  cache.clear();
  forgetProfile();
  forget();
}
