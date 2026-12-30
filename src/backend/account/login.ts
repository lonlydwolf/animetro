// Logging in with AniList: where the login button leads, and taking in the token AniList sends back. The token is taken
// in as this module loads, before anything reads it; session.ts imports it, so every page that can ask AniList does that.
import { inApp } from '../../platform/host.js';
import { store } from '../../platform/storage.js';
import { KEY } from './keys.js';

// AniList implicit-grant login lands back here with #access_token=...&state=...
// Only a login this app started is accepted: the state must match the one-time value loginUrl() made,
// so a crafted link can't quietly swap in someone else's account.
export let loginRejected = false;
const inHash = () => new URLSearchParams(location.hash.slice(1));
// never leave a token in the address bar
const clearHash = (): void => history.replaceState(null, '', location.pathname + location.search);
const hash = inHash();
if (hash.get('access_token')) {
  const expected = store.get(KEY.state);
  store.set(KEY.state, null);
  if (expected && hash.get('state') === expected) {
    store.set(KEY.token, hash.get('access_token'));
    store.set(KEY.user, null);
    store.set(KEY.me, null);
    store.set(KEY.me, null, () => sessionStorage);
  } else loginRejected = true;
  clearHash();
}
// When you're still signed in at AniList, it approves at once and the Mac app hands the token to a My pass that never
// left the screen. Only the hash changes then, so nothing loads: start the page again to take the token in above.
// Only while logged out, as My pass is when it offers the login: with a login in place nobody asked for this token,
// and a reload could cut off a list change that is still saving.
addEventListener('hashchange', () => {
  if (!inHash().get('access_token')) return;
  if (store.get(KEY.token)) clearHash();
  else location.reload();
});

// Who AniList is asked to log you in for. AniList sends the token only to the redirect URL a client registered,
// so a client works on exactly one address.
// - The Mac app: Animetro's own client, registered with the redirect animetro://auth, which the app's window
//   catches (macos/Animetro.swift) and hands to pass.html. One click, nothing to set up. A client ID is public by
//   design: this is AniList's implicit grant, where no client secret exists, and none is used or kept anywhere.
// - A website: register a client at anilist.co/settings/developer with the redirect URL <site>pass.html and fill
//   in WEB below; every visitor on that site then gets one click too.
// - Anywhere else (like localhost): riders paste a client ID of their own, registered for that address.
const MAC_CLIENT = '56211';
const WEB = { clientId: '', site: '' }; // e.g. { clientId: '12345', site: 'https://you.github.io/animetro/' }
const builtInClient = (): string => (inApp ? MAC_CLIENT : WEB.clientId && location.href.startsWith(WEB.site) ? WEB.clientId : '');
export const builtInLogin = () => !!builtInClient();
export const clientId = () => builtInClient() || store.get(KEY.client) || '';

export function setClientId(id: string): void { store.set(KEY.client, id.trim()); }
export function loginUrl(): string {
  const state = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
  store.set(KEY.state, state);
  return `https://anilist.co/api/v2/oauth/authorize?client_id=${encodeURIComponent(clientId())}&response_type=token&state=${state}`;
}
