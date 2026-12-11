// Everything comes live from AniList. The only things kept in the browser are
// your login token / username (localStorage) and a per-tab copy of your profile
// (sessionStorage) so each page doesn't spend a request asking "who am I?".
import type { GqlError, Media, MediaList, MediaListCollection, MediaListStatus, Rider, User } from './anilist.js';

// gql() announces rate-limit waits as a 'ratelimit' event on window, with the seconds left as its detail.
declare global { interface WindowEventMap { ratelimit: CustomEvent<number> } }

const API = 'https://graphql.anilist.co';
const KEY = { token: 'animetro.token', client: 'animetro.client', user: 'animetro.user', me: 'animetro.me', adult: 'animetro.adult', blur: 'animetro.blur', state: 'animetro.loginState' } as const;

export const store = {
  get: (k: string, s: Storage = localStorage): string | null => { try { return s.getItem(k); } catch { return null; } },
  set: (k: string, v: string | null | undefined, s: Storage = localStorage): void => { try { if (v == null) s.removeItem(k); else s.setItem(k, v); } catch {} },
};

// AniList implicit-grant login lands back here with #access_token=...&state=...
// Only a login this app started is accepted: the state must match the one-time value loginUrl() made,
// so a crafted link can't quietly swap in someone else's account.
export let loginRejected = false;
const hash = new URLSearchParams(location.hash.slice(1));
if (hash.get('access_token')) {
  const expected = store.get(KEY.state);
  store.set(KEY.state, null);
  if (expected && hash.get('state') === expected) {
    store.set(KEY.token, hash.get('access_token'));
    store.set(KEY.user, null);
    store.set(KEY.me, null, sessionStorage);
  } else loginRejected = true;
  history.replaceState(null, '', location.pathname + location.search); // never leave a token in the address bar
}
export const token = () => store.get(KEY.token);
// Running inside the macOS app (pages load from animetro://) rather than a browser.
export const inApp = location.protocol === 'animetro:';

// 18+ titles stay hidden until the rider opts in (header "18+" button).
export const prefs = {
  adult: () => store.get(KEY.adult) === '1',
  blur: () => store.get(KEY.blur) !== '0',
  set(adult: boolean, blur: boolean) { store.set(KEY.adult, adult ? '1' : null); store.set(KEY.blur, blur ? null : '0'); },
};
// GraphQL isAdult argument: false hides 18+, undefined (omitted) allows everything.
export const adultArg = () => (prefs.adult() ? undefined : false);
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
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

// ---- rate limit ----------------------------------------------------------
// AniList says how many requests are left in this window (X-RateLimit-Remaining, out of X-RateLimit-Limit,
// which it lowers when it's busy) and, once you're out, when the window resets (X-RateLimit-Reset, unix
// seconds). Two reasons to wait, one place that waits (gate()), once per request:
// - refused (429): a hard deadline, pausedUntil. Only ever moves later: a success from a request that was
//   already in flight says nothing about the refusal, so it can't lift it.
// - running low: left/resetAt, refreshed by every response.
// Retry-After is only a fallback, since AniList doesn't expose it to browsers (CORS).
let left = Infinity, limit = 0, resetAt = 0, pausedUntil = 0, heardAt = 0; // heardAt: when a response last said how many are left
const WINDOW = 60_000; // AniList counts per minute
const MIN_WAIT = 1_000, MAX_WAIT = 65_000, FALLBACK_WAIT = 15_000, RETRIES = 3;
// room for requests already in flight: a tenth of the limit, whatever AniList currently says it is
const margin = () => (limit ? Math.max(1, Math.ceil(limit / 10)) : 3);
const num = (res: Response, name: string): number | null => { const v = res.headers.get(name); return v == null || v.trim() === '' || !isFinite(+v) ? null : +v; };
const bound = (ms: number) => Math.min(Math.max(ms, MIN_WAIT), MAX_WAIT);
// ms until X-RateLimit-Reset, or null if it's missing or already past
function untilReset(res: Response): number | null {
  const reset = num(res, 'X-RateLimit-Reset');
  const ms = reset == null ? 0 : reset * 1000 - Date.now();
  return ms > 0 ? bound(ms) : null;
}
// soft: wait while running low (inside the margin). A request whose room was booked with reserve() isn't held for
// the margin, only for a 429 pause or AniList saying none are left at all.
const low = (soft = true) => left <= (soft ? margin() : 0);
const waitUntil = (soft = true) => Math.max(pausedUntil, low(soft) ? resetAt : 0);
async function gate(soft = true) {
  // a loop: a 429 that lands during the wait can move the deadline later
  for (let until = waitUntil(soft); Date.now() < until; until = waitUntil(soft)) {
    dispatchEvent(new CustomEvent('ratelimit', { detail: Math.ceil((until - Date.now()) / 1000) }));
    await sleep(until - Date.now());
  }
  if (low(soft)) left = Infinity; // new window; the next response says how many are really left
}

// Book room for `n` requests that must go out back to back, such as a check and the save it allows: wait (before
// the first of them, never between) until a 429 pause is over and n more would still leave the margin, then count
// them as used, so other requests see that budget as taken while they're on their way. Send them with
// { reserved: true }.
export async function reserve(n: number): Promise<void> {
  for (;;) {
    let until = pausedUntil;
    if (left - n < margin()) {
      // the window we last heard about ends at AniList's Reset if it sent one, at the latest a minute after we heard
      const ends = left <= margin() && resetAt ? resetAt : heardAt + WINDOW;
      if (Date.now() >= ends) left = Infinity; // it's over: the next response says how many are really left
      else until = Math.max(until, ends);
    }
    if (Date.now() >= until) break;
    dispatchEvent(new CustomEvent('ratelimit', { detail: Math.ceil((until - Date.now()) / 1000) }));
    await sleep(until - Date.now());
  }
  if (left !== Infinity) left -= n;
}
function track(res: Response): void {
  const lim = num(res, 'X-RateLimit-Limit');
  if (lim != null && lim > 0) limit = lim;
  const n = num(res, 'X-RateLimit-Remaining');
  const reset = untilReset(res);
  if (res.status === 429) {
    // refused: pause everything until the reset, however we can learn it
    const after = num(res, 'Retry-After');
    pausedUntil = Math.max(pausedUntil, Date.now() + (reset ?? (after != null && after > 0 ? bound(after * 1000) : FALLBACK_WAIT)));
    return;
  }
  if (n == null) return;
  left = n;
  heardAt = Date.now();
  if (left > margin()) return;
  // running low. AniList usually only sends Reset once you're out; without it, assume the window ends in a minute
  if (reset != null) resetAt = Date.now() + reset;
  else if (Date.now() >= resetAt) resetAt = Date.now() + WINDOW;
}

// ---- short-lived cache ------------------------------------------------------
// Same question within 5 minutes in this tab = same answer, no request. Lives in sessionStorage,
// so it's gone when the tab closes. A list change (mutation) wipes only the answers it can have changed:
// those are stored under PREFIX + 'p.' (see LIST_BOUND), so public lookups like crawls and media pages survive.
const TTL = 5 * 60_000, PREFIX = 'animetro.q.';
const digest = (str: string): string => { let h = 5381; for (let i = 0; i < str.length; i++) h = (h * 33) ^ str.charCodeAt(i); return (h >>> 0).toString(36); };
interface Cached { t: number; d: unknown }
const cache = {
  get(k: string): unknown {
    try {
      const v = JSON.parse(sessionStorage.getItem(PREFIX + k) ?? 'null') as Cached | null;
      return v && Date.now() - v.t < TTL ? v.d : null;
    } catch { return null; }
  },
  set(k: string, d: unknown): void {
    const v = JSON.stringify({ t: Date.now(), d });
    if (v.length > 1_000_000) return; // huge lists aren't worth the space
    try { sessionStorage.setItem(PREFIX + k, v); } catch { cache.clear(); try { sessionStorage.setItem(PREFIX + k, v); } catch {} }
  },
  clear(prefix = PREFIX): void { try { for (let i = sessionStorage.length; i--;) { const k = sessionStorage.key(i); if (k?.startsWith(prefix)) sessionStorage.removeItem(k); } } catch {} },
};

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

// An error AniList answered with (its GraphQL errors[0]), carrying the HTTP-like status it gave, such as 404.
export class AniListError extends Error {
  readonly status: number | undefined;
  constructor(message: string, status?: number) { super(message); this.name = 'AniListError'; this.status = status; }
}

// A batch save that AniList only partly made: saved lists the media ids that went through.
export class PartialSave extends Error {
  readonly saved: number[];
  constructor(message: string, saved: number[]) { super(message); this.name = 'PartialSave'; this.saved = saved; }
}

export type Variables = Record<string, unknown>;
export interface GqlOptions {
  fresh?: boolean;
  remember?: boolean;
  retry?: boolean;
  reserved?: boolean;
  tries?: number;
}
interface GqlResponse<T> { data?: T | null; errors?: GqlError[] }

// fresh: don't answer from the cache. remember: false = don't put the answer in it either.
// reserved: its room was booked with reserve(), so it doesn't wait for running low (a 429 pause still applies).
// retry: false = one attempt, now: no waiting out a rate-limit pause first and no resend after a 429 (both throw
// RateLimited instead). For a save that was checked just before it goes out: a resend after the wait would act on
// a check that may no longer hold (another account signed in, or the list changed meanwhile).
// T is the shape of `data` the query asks for. AniList's answer isn't checked against it at runtime: the query and
// its T are written together, so keep them in step.
export async function gql<T>(query: string, variables: Variables = {}, { fresh = false, remember = true, retry = true, reserved = false, tries = RETRIES }: GqlOptions = {}): Promise<T> {
  const mutation = /^\s*mutation/.test(query);
  const personal = PERSONAL.test(query);
  const listBound = personal || LIST_BOUND.test(query);
  const key = (listBound ? 'p.' : '') + digest(query + JSON.stringify(variables) + (personal ? token() || store.get(KEY.user) || '' : ''));
  const hit = !mutation && !fresh && cache.get(key);
  if (hit) return hit as T;
  if (mutation && meFor !== undefined && meFor !== account()) { // see the storage listener below
    location.reload();
    throw new Error('Your AniList login changed in another tab. Reloading…');
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (token() && personal) headers['Authorization'] = 'Bearer ' + token();
  if (!retry && Date.now() < waitUntil(!reserved)) throw new RateLimited();
  await gate(!reserved); // with retry: false there's nothing to wait for by now
  let res: Response;
  try {
    res = await fetch(API, { method: 'POST', headers, body: JSON.stringify({ query, variables }) });
  } catch {
    throw new Error("Couldn't reach AniList. Check your connection and try again.");
  }
  track(res);
  if (res.status === 429) { // track() set the pause; the retry's own gate() waits it out, so waits never stack
    if (!retry) throw new RateLimited();
    if (tries > 0) return gql<T>(query, variables, { fresh, remember, reserved, tries: tries - 1 });
    throw new Error('AniList is turning requests away right now. Wait a minute and try again.');
  }
  const json = await (res.json() as Promise<GqlResponse<T>>).catch((): GqlResponse<T> => ({}));
  if (json.errors?.some(e => e.status === 401 || /invalid token/i.test(e.message))) {
    logout();
    location.reload();
  }
  const empty = !json.data || Object.values(json.data).every(v => v == null);
  const first = json.errors?.[0];
  if (first && empty) throw new AniListError(first.message, first.status);
  if (!json.data) throw new Error('AniList returned an empty response.');
  if (mutation) cache.clear(PREFIX + 'p.'); else if (!json.errors && remember) cache.set(key, json.data);
  return json.data;
}

// ---- who's riding -------------------------------------------------------
const ME_FIELDS = 'id name avatar{large} bannerImage siteUrl options{profileColor}';
// The saved username has no AniList account (AniList answered 404). Its own type so a page can tell
// "that user doesn't exist" apart from "couldn't reach AniList"; the message already says which name.
export class UnknownUser extends Error {
  readonly username: string;
  constructor(name: string) { super(`No AniList user called "${name}".`); this.name = 'UnknownUser'; this.username = name; }
}

// Who this page acts for: see identity().
export interface Identity { readonly riderId: number | null; readonly canWrite: boolean; readonly account: string }

// The cached profile is stamped with the account it belongs to: a fingerprint of the token (never the token
// itself) or the username. Log in as someone else and the stamp no longer matches, so it's fetched again.
const account = (): string => { const t = token(), u = store.get(KEY.user); return t ? 't:' + digest(t) : u ? 'u:' + u : ''; };
let mePromise: Promise<Rider | null> | null | undefined;
let meFor: string | undefined; // the account this page's identity (and so its list and save buttons) was built for
let meNow: Identity | undefined; // what me() last resolved to, as identity() hands it out
// null only means nobody is logged in (no token, no username). Anything else that stops us knowing who you
// are (offline, AniList down, an unknown username) rejects, so pages show the error rather than the
// "Connect AniList" screen. A rejection isn't remembered: the next call asks again.
export function me(): Promise<Rider | null> {
  if (!mePromise) {
    const who = (meFor = account()), p = (mePromise = whoAmI(who));
    p.then(u => { if (mePromise === p) meNow = Object.freeze({ riderId: u?.id ?? null, canWrite: !!u?.canWrite, account: who }); },
      () => { if (mePromise === p) mePromise = null; });
  }
  return mePromise;
}
// Who this page acts for, right now, without waiting: { riderId, canWrite, account } from the identity me() resolved
// (account: a fingerprint of the token, or the username; riderId null if nobody is), or undefined if me() hasn't resolved or the signed-in
// account is no longer the one it resolved for.
export const identity = (): Identity | undefined => (meNow && meNow.account === account() ? meNow : undefined);
async function whoAmI(who: string): Promise<Rider | null> {
  if (!who) return null;
  try {
    const cached = JSON.parse(store.get(KEY.me, sessionStorage) ?? 'null') as { who: string; user: Rider | null } | null;
    if (cached?.who === who) return cached.user;
  } catch {}
  // Identity has its own cache (KEY.me, written only on success). Through the query cache, an empty answer
  // would be replayed for 5 minutes and a retry could never recover.
  const ask = { fresh: true, remember: false };
  let user: Rider | null = null;
  const name = store.get(KEY.user);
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
  if (account() === who) store.set(KEY.me, JSON.stringify({ who, user }), sessionStorage);
  return user;
}

// Another tab logged in, logged out or switched account. Everything on this page (name, list, save buttons)
// belongs to the old account while saves would go out under the new token, so start over.
// (gql refuses a save in the moment before this event arrives.)
addEventListener('storage', e => {
  if (e.storageArea !== localStorage || (e.key !== null && e.key !== KEY.token && e.key !== KEY.user)) return;
  store.set(KEY.me, null, sessionStorage);
  mePromise = meFor = meNow = undefined;
  location.reload();
});

export function useUsername(name: string): void {
  store.set(KEY.user, name.trim());
  store.set(KEY.token, null);
  store.set(KEY.me, null, sessionStorage);
  mePromise = meFor = meNow = undefined;
}
export function setClientId(id: string): void { store.set(KEY.client, id.trim()); }
export function loginUrl(): string {
  const state = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
  store.set(KEY.state, state);
  return `https://anilist.co/api/v2/oauth/authorize?client_id=${encodeURIComponent(clientId())}&response_type=token&state=${state}`;
}
export function logout(): void {
  [KEY.token, KEY.user].forEach(k => store.set(k, null));
  cache.clear();
  store.set(KEY.me, null, sessionStorage);
  mePromise = meFor = meNow = undefined;
}

// Map of mediaId -> {status, progress, score} for the current rider, in one request.
// Best effort, like the lookup itself: if who you are can't be read, cards just show no list badges.
export type ListBadge = Required<Pick<MediaList, 'mediaId' | 'status' | 'progress' | 'score' | 'updatedAt'>>;
export async function listStatus(ids: number[]): Promise<Map<number, ListBadge>> {
  const user = await me().catch(() => null);
  const out = new Map<number, ListBadge>();
  if (!user || !ids.length) return out;
  const pages = Math.ceil(ids.length / 50);
  const parts = Array.from({ length: pages }, (_, i) =>
    `p${i}: Page(page:${i + 1},perPage:50){ mediaList(userId:$u,type:ANIME,mediaId_in:$ids){ mediaId status progress score updatedAt } }`);
  type Pages = Record<string, { mediaList: (ListBadge | null)[] | null } | null>; // a page or an entry can be null
  const d = await gql<Pages>(`query($u:Int,$ids:[Int]){ ${parts.join(' ')} }`, { u: user.id, ids }).catch((): Pages => ({}));
  Object.values(d).forEach(p => p?.mediaList?.forEach(e => { if (e) out.set(e.mediaId, e); }));
  return out;
}

// Every title on the rider's list as Map(mediaId -> status). One request, kept in memory for this page only.
// If it can't be read it rejects and is asked again next time: an empty Map would quietly tell "new to me"
// that you've seen nothing.
// a status can be null: AniList's MediaList.status is nullable (the entry is there, its status isn't known)
let listPromise: Promise<Map<number, MediaListStatus | null>> | null | undefined;
export function myList(): Promise<Map<number, MediaListStatus | null>> {
  if (!listPromise) {
    const p = (listPromise = me().then(async user => {
      if (!user) return new Map<number, MediaListStatus | null>();
      type Entry = { mediaId: number; status: MediaListStatus | null };
      const d = await gql<{ MediaListCollection: MediaListCollection<Entry> }>(`query($u:Int){ MediaListCollection(userId:$u,type:ANIME){ lists{ entries{ mediaId status } } } }`, { u: user.id });
      return new Map(d.MediaListCollection.lists.flatMap(l => l.entries).map(e => [e.mediaId, e.status]));
    }));
    p.catch(() => { if (listPromise === p) listPromise = null; });
  }
  return listPromise;
}
// "Seen" = anything you've started, finished or given up on. Planning still counts as new.
export const seenIds = async (): Promise<number[]> => [...(await myList())].filter(([, s]) => s !== 'PLANNING').map(([id]) => id);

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

// ---- shared bits ----------------------------------------------------------
export const CARD = 'id title{english romaji} format status episodes duration seasonYear averageScore popularity genres coverImage{large color} isAdult';

// title() lives in title.ts, which loads without this module's start-up; it's re-exported for the pages that import it here.
export { title } from './title.js';

// AniList's SEARCH_MATCH loves obscure synonym hits ("Demon Slayer" -> a 1996 OVA called Onigiri).
// Re-rank: exact title match, then titles containing the query by popularity, then the rest as-is.
export function rankSearch<M extends Pick<Media, 'title' | 'popularity'>>(list: M[], q: string): M[] {
  const n = (s: string | null | undefined) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const want = n(q);
  const names = (m: M) => [n(m.title?.english), n(m.title?.romaji)];
  const tier = (m: M) => (names(m).includes(want) ? 0 : names(m).some(t => t.includes(want)) ? 1 : 2);
  return list.map((m, i) => ({ m, i })).sort((a, b) => tier(a.m) - tier(b.m) || (tier(a.m) === 1 ? (b.m.popularity ?? 0) - (a.m.popularity ?? 0) : a.i - b.i)).map(x => x.m);
}

export function plainText(html: string | null | undefined = ''): string {
  html ??= '';
  const doc = new DOMParser().parseFromString(html.replace(/<br\s*\/?>/gi, '\n'), 'text/html');
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

// "Ticket class" — AniList has no official age rating, so we estimate from genres/tags.
// isAdult: false = never 18+, true = only 18+, undefined = follow the rider's 18+ setting.
export interface Ticket {
  readonly label: string;
  readonly note: string;
  readonly isAdult?: boolean;
  readonly gated?: boolean;
  readonly genre_not_in: readonly string[];
  readonly tag_not_in: readonly string[];
}
export type TicketKey = 'everyone' | 'teen' | 'mature' | 'adult';
export const TICKETS: Record<TicketKey, Ticket> = {
  everyone: { label: 'Everyone', note: 'No horror, gore, nudity or fan service', isAdult: false, genre_not_in: ['Ecchi', 'Hentai', 'Horror'], tag_not_in: ['Gore', 'Nudity', 'Torture', 'Suicide', 'Cannibalism'] },
  teen: { label: 'Teen', note: 'No fan service or nudity', isAdult: false, genre_not_in: ['Ecchi', 'Hentai'], tag_not_in: ['Nudity'] },
  mature: { label: 'Mature', get note() { return prefs.adult() ? 'Anything goes, 18+ included' : 'Anything except 18+ titles'; }, genre_not_in: [], tag_not_in: [] },
  adult: { label: '18+ only', note: 'Only titles AniList marks as adult, mostly hentai', isAdult: true, gated: true, genre_not_in: [], tag_not_in: [] },
};
export const isTicket = (k: unknown): k is TicketKey => typeof k === 'string' && Object.hasOwn(TICKETS, k);
export const tickets = (): [TicketKey, Ticket][] => (Object.entries(TICKETS) as [TicketKey, Ticket][]).filter(([, t]) => !t.gated || prefs.adult());
export const ticketAdult = (t: Ticket): boolean | undefined => (t.isAdult ?? adultArg());
