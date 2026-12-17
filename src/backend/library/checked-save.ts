// Your AniList list as a page changes it: the entries a lookup finds, and the checked save every status and progress
// change goes through, so a page doesn't write from a view of your list that was out of date when you clicked (see
// below for the one window it can't close). Rapid rating's scores (rating.ts) don't go through it. No DOM: what a page shows about it
// (status tags, "+ Planning", the sentences after a save) lives in src/frontend/library/plan.ts.
import type { MediaList, Rider } from '../integrations/anilist/types.js';
import { gql, RateLimited, type GqlOptions, type Variables } from '../integrations/anilist/gql.js';
import { me, identity, type Identity } from '../account/index.js';
import { reserve } from '../integrations/anilist/rate-limit.js';
import { saveEntries, PartialSave, type EntryChange, type Saved } from './save-entries.js';
import { changes as kept, fateOf, type Changes, type Overlap, type Settled } from './unconfirmed.js';
import { isListStatus } from './unconfirmed-rules.js';
import { setsEntry } from './pending.js';

export { isListStatus };
/** What a lookup knows about one of your entries. */
export type Entry = Pick<MediaList, 'status' | 'progress' | 'updatedAt'> & { mediaId: number; score?: number | null };
/** Who the lookup is for: me()'s rider, or the account a click belongs to. */
export interface Who { id: number | null; canWrite?: boolean }
export type Query = <T>(query: string, variables: Variables, options: GqlOptions) => Promise<T>;
export interface LookupOptions { viewer?: boolean; fresh?: boolean; reserved?: boolean; retry?: boolean }
export type Lookup = (user: Who | null | undefined, ids: number[], query?: Query, options?: LookupOptions) => Promise<Map<number, Entry> | null>;
export type Save = (entries: EntryChange[], options: Pick<GqlOptions, 'retry' | 'reserved'>) => Promise<Record<string, Saved | null> | undefined>;

// The rider's entries for `ids` as Map(mediaId -> entry), or null when AniList couldn't be asked. Unlike
// listStatus() a failed lookup is never an empty Map: "couldn't check" must not read as "not on your list".
// `viewer` also asks AniList whose token this is and gives null unless it's `user`; `fresh` skips the cache;
// `reserved`: its room was booked with reserve() (see saveChecked).
export const listedStatus: Lookup = async (user, ids, query = gql, { viewer = false, fresh = false, reserved = false, retry = true } = {}) => {
  if (!user || !ids.length) return new Map();
  const parts = Array.from({ length: Math.ceil(ids.length / 50) }, (_, i) =>
    `p${i}: Page(page:${i + 1},perPage:50){ mediaList(userId:$u,type:ANIME,mediaId_in:$ids){ mediaId status progress score updatedAt } }`);
  try {
    type Answer = Record<string, { mediaList?: (Entry | null)[] | null } | null | undefined> & { Viewer?: { id: number } | null };
    const d = await query<Answer | null>(`query($u:Int,$ids:[Int]){ ${viewer ? 'Viewer{ id } ' : ''}${parts.join(' ')} }`, { u: user.id, ids }, { fresh, ...(reserved ? { reserved } : {}), ...(retry ? {} : { retry }) });
    if (viewer && d?.Viewer?.id !== user.id) return null; // the token belongs to someone else now
    const pages = parts.map((_, i) => d?.[`p${i}`]?.mediaList);
    if (!pages.every(p => Array.isArray(p))) return null; // a page missing from a partial answer counts as unknown
    const entries = pages.flat();
    // an entry we can't pin to a show (nulled by a partial answer) could be any of them: all unknown
    if (!entries.every((e): e is Entry => !!e && Number.isInteger(e.mediaId))) return null;
    return new Map(entries.map(e => [e.mediaId, e]));
  } catch { return null; }
};

// For a page that shows your list next to public content (a show, a line): who you are and your entries for `ids`,
// read together. Resolves { user, list, error }. On success list is a Map, and a show missing from it is confirmed
// not on your list. If who you are or the list can't be read, user is null, list is empty and error says why, so the
// page renders read-only with a note instead of offering adds and +1s built on a list it never saw.
export interface RiderList<U> { user: U | null; list: Map<number, Entry>; error: unknown }
// The rider is me() unless a caller passes its own, and then the list is typed by what that one returns.
export function riderList(ids: number[], options?: { rider?: never; lookup?: Lookup }): Promise<RiderList<Rider>>;
export function riderList<U extends Who>(ids: number[], options: { rider: () => Promise<U | null>; lookup?: Lookup }): Promise<RiderList<U>>;
export async function riderList(ids: number[], { rider = me, lookup = listedStatus }: { rider?: () => Promise<Who | null>; lookup?: Lookup } = {}): Promise<RiderList<Who>> {
  let user: Who | null;
  try { user = await rider(); } catch (error) { return { user: null, list: new Map(), error }; }
  if (!user) return { user: null, list: new Map(), error: null };
  const list = await lookup(user, ids);
  return list ? { user, list, error: null } : { user: null, list: new Map(), error: new Error("AniList didn't answer") };
}

// 'listed': on your list with a status we know. 'absent': confirmed not on your list, the only state that may add.
// 'unknown': the list couldn't be checked, or the show is on it but its status is null, missing or unrecognised.
export type SlotState = 'listed' | 'absent' | 'unknown';
export function slotState(entry: Pick<MediaList, 'status'> | null | undefined, known = true): SlotState {
  if (entry) return isListStatus(entry.status) ? 'listed' : 'unknown';
  return known ? 'absent' : 'unknown';
}

// ---- saving what the page showed ------------------------------------------------------------------------------
// A page shows your list as it was when it loaded; another tab or app may have changed it since. A save built
// from that view (+ Planning on a show that "isn't on your list", +1 from an old episode count) could then undo
// what you did elsewhere, e.g. move a Completed show back to Planning. So every change is checked at the click:
// one fresh lookup for all of them, asked as the account that's signed in (Viewer must still be the rider this page
// shows), then one save, sent once, of only the changes whose entry is still exactly what the page showed.
// What the check can't see: AniList's save takes no condition, so an update from elsewhere that lands after the
// lookup and before AniList runs the save is still overwritten. The window is one round trip, not the page's age.

// The entry the page showed is still the entry on AniList: both absent, or same status and progress.
export const unchanged = (seen: Pick<MediaList, 'status' | 'progress'> | null | undefined, now: Pick<MediaList, 'status' | 'progress'> | null | undefined): boolean => (seen ? !!now && now.status === seen.status && (now.progress ?? 0) === (seen.progress ?? 0) : !now);

// items: [{ id, seen, change }]: seen = the entry the page showed (undefined: not on your list), change = the
// fields to save. current(): false once the caller no longer wants this answer (checked after the lookup).
// Resolves to {
//   saved:   Map(id -> entry as AniList saved it),
//   changed: Map(id -> entry now, null if it's gone): not what the page showed, so not saved,
//   unknown: [ids] not saved, nor sent: the list couldn't be checked, or the account changed,
//   unconfirmed: [ids] sent, but AniList never confirmed them (its answer was lost, or it failed or left them out):
//            each may or may not be saved. error says what went wrong. Never resent here: checkList() finds out, and
//            each is kept in this browser for its account until a fresh read does (unconfirmed.ts),
//   held: [ids] not sent: another tab changed or checked the show while the lookup was on its way, so what the lookup
//            found may be from before that. The next lookup is asked after it, and can tell,
//   refused: [ids] sent, and AniList answered that it didn't save them (every error a 4xx). error says why,
//   rateLimited: AniList refused the save for now; nothing was saved,
//   readOnly: nobody who can write is signed in; stale: current() said no. Nothing was saved for either.
// }
//
// One at a time, page-wide: every check-and-save waits its turn in one queue, and books room for its two requests
// (reserve(2)) before it starts, so clicks on different shows can't burst past AniList's rate limit together. Any
// waiting happens there, before the fresh check, never between the check and the save.
// The click belongs to the account that was signed in when it was made: identity() is read synchronously as it's made
// ({ riderId, account }, from the identity the page rendered with; none yet: unknown, nothing saved) and the work is
// dropped (accountChanged, nothing saved) if either field differs after any wait (its turn in the queue, the
// rate-limit room, the check) - the last of those checks is right before the save.
// The fresh check is also a read of the list as that account, asked after any earlier change of these shows was over,
// so it settles the ones kept as unconfirmed (changes.observe()). And each change is written down right before it goes
// out (changes.sending()), so one whose answer never comes, even because the page closed, can still be found out about.
// A show another tab changed or checked while the check was on its way isn't saved (held), as far as this browser shows it
// (changes.overlap()). Another device's change isn't seen, nor one of another tab this page hasn't been told of yet.
export interface Item { id: number; seen: Pick<MediaList, 'status' | 'progress'> | null | undefined; change: Omit<EntryChange, 'mediaId'> }
export interface Deps { identity?: () => Identity | undefined; lookup?: Lookup; save?: Save; current?: () => boolean; room?: (n: number) => Promise<void>; changes?: Changes; now?: () => number }
export type SavedEntry = Partial<Entry> & { mediaId: number | string };
export interface Checked {
  saved: Map<number, SavedEntry>; changed: Map<number, Entry | null>; unknown: number[]; held: number[]; unconfirmed: number[]; refused: number[];
  rateLimited: boolean; readOnly: boolean; stale: boolean; accountChanged: boolean; error: Error | null;
}
let turn: Promise<unknown> = Promise.resolve();
export function saveChecked(items: Item[], deps: Deps = {}): Promise<Checked> {
  const as = (deps.identity || identity)();
  const run = turn.then(() => checkAndSave(items, deps, as));
  turn = run.catch(() => {});
  return run;
}
async function checkAndSave(items: Item[], { identity: who = identity, lookup = listedStatus, save = saveEntries, current = () => true, room = reserve, changes = kept, now = Date.now }: Deps, as: Identity | undefined): Promise<Checked> {
  const out: Checked = { saved: new Map(), changed: new Map(), unknown: [], held: [], unconfirmed: [], refused: [], rateLimited: false, readOnly: false, stale: false, accountChanged: false, error: null };
  const ids = items.map(x => x.id);
  if (!items.length) return out;
  if (!as) { out.unknown = ids; return out; } // can't tell who clicked
  if (!as.canWrite || as.riderId == null) { out.readOnly = true; return out; }
  const rider = as.riderId;
  const moved = () => { const now = who(); return now?.riderId !== as.riderId || now?.account !== as.account; };
  const drop = () => { out.accountChanged = true; out.unknown = ids; return out; };
  if (moved()) return drop(); // switched while this waited its turn
  await changes.refresh(); // which saves other pages still have on their way, before the check is asked
  await room(2); // the check and its save
  if (moved()) return drop(); // switched while waiting for rate-limit room
  const overlap = changes.overlap(rider), asked = now();
  let mine: Map<number, Entry> | null = null, settled: Settled[] = [], meanwhile: Overlap;
  try {
    mine = await lookup({ id: rider, canWrite: true }, ids, undefined, { viewer: true, fresh: true, reserved: true });
    // an answer for someone who isn't signed in now settles nothing, here or below
    const list = mine;
    if (list && !moved()) settled = changes.observe(rider, asked, list, ids.filter(id => !list.has(id)));
  } finally { meanwhile = overlap(settled); } // it listens until then
  if (!current()) { out.stale = true; return out; }
  // nothing is awaited between this check and the save call, so the save goes out as the account just checked
  if (moved()) return drop();
  const seen = new Set(meanwhile.changes.map(c => c.id));
  const risky = new Set(meanwhile.changes.filter(setsEntry).map(c => c.media));
  const any = [...meanwhile.settled].some(id => !seen.has(id)); // made and settled meanwhile: of which show isn't kept
  const go: Item[] = [];
  for (const x of items) {
    if (any || risky.has(x.id)) { out.held.push(x.id); continue; }
    if (!mine) { out.unknown.push(x.id); continue; }
    const now = mine.get(x.id);
    // AniList can answer with an entry whose status or progress an error nulled; comparing that with the entry the
    // page showed would read as "progress 0" and let an old screen write over newer progress. Not knowing is unknown:
    // nothing is saved. (A page that showed no entry needs only to know there is one: that is changed, as below.)
    if (x.seen && now && !(isListStatus(now.status) && Number.isInteger(now.progress))) out.unknown.push(x.id);
    else if (unchanged(x.seen, now)) go.push(x);
    else out.changed.set(x.id, now ?? null);
  }
  if (!mine || !go.length) return out;
  // written down before it goes out, as the entry the check just found: what the change replaces
  const flight = changes.sending(as, go.map(x => {
    const e = mine.get(x.id);
    return { media: x.id, sent: x.change, before: e ? { status: e.status, progress: e.progress, score: e.score } : null };
  }));
  try {
    // one attempt, now: a resend after a rate-limit wait would act on a check that may no longer hold
    const d = await save(go.map(x => ({ mediaId: x.id, ...x.change })), { retry: false, reserved: true });
    // AniList's answer for each entry, or (no status in it) the entry just checked with the change applied
    go.forEach((x, i) => { const e = d?.[`m${i}`]; out.saved.set(x.id, e?.status ? { ...e, mediaId: e.mediaId ?? x.id } : applied(x)); flight.settle(x.id, 'saved'); });
  } catch (err) {
    const fate = fateOf(err);
    for (const x of go) flight.settle(x.id, fate === 'unconfirmed' && savedIn(err).has(x.id) ? 'saved' : fate);
    if (fate === 'unsent') { out.accountChanged = true; out.unknown = ids; return out; } // never left: the login changed
    if (err instanceof RateLimited) { out.rateLimited = true; return out; } // refused before AniList did anything
    out.error = err instanceof Error ? err : new Error(String(err));
    if (fate === 'refused') { out.refused = go.map(x => x.id); return out; } // AniList answered that it saved none of them
    // Any other failure may come after AniList ran the save: the connection dropped on the way back, the answer
    // couldn't be read, or AniList failed some of a batch. gql() can't say whether the request got there, so only
    // what AniList confirmed counts as saved; the rest is unconfirmed, not "not saved", and is never sent again here.
    const ok = savedIn(err);
    for (const x of go) if (ok.has(x.id)) out.saved.set(x.id, applied(x)); else out.unconfirmed.push(x.id);
  }
  return out;
}
// The shows a batch AniList only partly saved did save (a test's stand-in save may throw a plain error with saved on it).
const savedIn = (err: unknown): Set<number> => new Set<number>(err instanceof PartialSave ? err.saved : (err as { saved?: number[] } | null)?.saved || []);
// What a save AniList confirmed without saying what it saved leaves: the entry the check found (the one the page
// showed), with the change on top. So a progress-only save keeps the status it was saved under.
const applied = (x: Item): SavedEntry => ({ mediaId: x.id, ...(x.seen ? { status: x.seen.status, progress: x.seen.progress } : {}), ...x.change });

// "Add to Planning" for shows the page showed as not on your list.
export const addToPlanning = (ids: number[], deps?: Deps): Promise<Checked> => saveChecked(ids.map(id => ({ id, seen: undefined, change: { status: 'PLANNING' } })), deps);

// ---- finding out what an unconfirmed save did ----------------------------------------------------------------
// "Check list" after a save AniList never confirmed: one fresh lookup of `ids`, asked as the account that was signed
// in at the click (Viewer must still be that rider), and nothing else: it never saves or resends. It waits its turn in
// the same queue as saves, so a save still on its way is answered first, and books room for its one request (reserve(1)).
// Resolves { list, accountChanged }: list is the entries found (Map, a show missing from it is confirmed absent), or
// null when that couldn't be learned: AniList didn't answer, nobody is signed in, or the account changed (then
// accountChanged is true). Nothing read as another account is ever returned.
// What it finds settles the unconfirmed changes of these shows that were over before it was asked (changes.observe()),
// for an account signed in with a login (a username's read can't see a private entry, so it settles nothing).
// claim: reconcile.ts's automatic check, which may spend its one try per change only on a request that really goes out:
// called after every wait and right before the lookup, it returns the shows still to ask about (none: nothing is asked).
// That lookup is sent once: a 429 isn't resent (gql() pauses for it), so it reads as "couldn't learn" and they stay open.
// settled: the unconfirmed changes what it found settled. meanwhile: what happened to the account's changes while it was on
// its way (changes.overlap()): another read may have settled one, and which of the two saw the list last isn't known. A
// change settled before this was asked isn't there: then this one is the newer (unless this tab is told of it only now).
export interface Rechecked { list: Map<number, Entry> | null; accountChanged: boolean; settled: Settled[]; meanwhile: Overlap }
export type CheckDeps = Pick<Deps, 'identity' | 'lookup' | 'room' | 'changes' | 'now'> & { claim?: (ids: number[]) => number[] };
export function checkList(ids: number[], deps: CheckDeps = {}): Promise<Rechecked> {
  const as = (deps.identity || identity)();
  const run = turn.then(() => recheck(ids, deps, as));
  turn = run.catch(() => {});
  return run;
}
async function recheck(ids: number[], { identity: who = identity, lookup = listedStatus, room = reserve, changes = kept, now = Date.now, claim }: CheckDeps, as: Identity | undefined): Promise<Rechecked> {
  const out: Rechecked = { list: null, accountChanged: false, settled: [], meanwhile: { changes: [], settled: new Set() } };
  if (!as) return out; // can't tell who clicked
  const moved = () => { const now = who(); return now?.riderId !== as.riderId || now?.account !== as.account; };
  if (moved()) return { ...out, accountChanged: true };
  if (!ids.length) return { ...out, list: new Map() };
  await changes.refresh();
  await room(1); // nothing awaited after this: no pause can start before the one request goes out
  if (moved()) return { ...out, accountChanged: true };
  const ask = claim ? claim(ids) : ids;
  if (!ask.length) return out;
  const rider = as.canWrite ? as.riderId : null, overlap = rider == null ? null : changes.overlap(rider), asked = now();
  // the automatic check is one request: one AniList turns away (429) isn't sent again, and the changes stay open
  const mine = await lookup({ id: as.riderId, canWrite: as.canWrite }, ask, undefined, { viewer: true, fresh: true, reserved: true, ...(claim ? { retry: false } : {}) }).catch(() => null);
  if (moved()) { overlap?.([]); return { ...out, accountChanged: true }; } // an answer for someone who isn't signed in now
  const settled = mine && rider != null ? changes.observe(rider, asked, mine, ask.filter(id => !mine.has(id)), undefined, !!claim) : [];
  return { ...out, list: mine, settled, ...(overlap ? { meanwhile: overlap(settled) } : {}) };
}
