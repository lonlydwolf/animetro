import type { MediaList, MediaListStatus, Rider } from './anilist.js';
import { gql, me, token, identity, saveEntries, reserve, RateLimited, PartialSave, type EntryChange, type GqlOptions, type Identity, type Saved, type Variables } from './api.js';
import { esc, STATUS } from './ui.js';

/** What a lookup knows about one of your entries. */
export type Entry = Pick<MediaList, 'status' | 'progress' | 'updatedAt'> & { mediaId: number };
/** Who the lookup is for: me()'s rider, or the account a click belongs to. */
export interface Who { id: number | null; canWrite?: boolean }
export type Query = <T>(query: string, variables: Variables, options: GqlOptions) => Promise<T>;
export interface LookupOptions { viewer?: boolean; fresh?: boolean; reserved?: boolean }
export type Lookup = (user: Who | null | undefined, ids: number[], query?: Query, options?: LookupOptions) => Promise<Map<number, Entry> | null>;
export type Save = (entries: EntryChange[], options: Pick<GqlOptions, 'retry' | 'reserved'>) => Promise<Record<string, Saved | null> | undefined>;

// The rider's entries for `ids` as Map(mediaId -> entry), or null when AniList couldn't be asked. Unlike
// listStatus() a failed lookup is never an empty Map: "couldn't check" must not read as "not on your list".
// `viewer` also asks AniList whose token this is and gives null unless it's `user`; `fresh` skips the cache;
// `reserved`: its room was booked with reserve() (see saveChecked).
export const listedStatus: Lookup = async (user, ids, query = gql, { viewer = false, fresh = false, reserved = false } = {}) => {
  if (!user || !ids.length) return new Map();
  const parts = Array.from({ length: Math.ceil(ids.length / 50) }, (_, i) =>
    `p${i}: Page(page:${i + 1},perPage:50){ mediaList(userId:$u,type:ANIME,mediaId_in:$ids){ mediaId status progress updatedAt } }`);
  try {
    type Answer = Record<string, { mediaList?: (Entry | null)[] | null } | null | undefined> & { Viewer?: { id: number } | null };
    const d = await query<Answer | null>(`query($u:Int,$ids:[Int]){ ${viewer ? 'Viewer{ id } ' : ''}${parts.join(' ')} }`, { u: user.id, ids }, { fresh, ...(reserved ? { reserved } : {}) });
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
const listed = (s: string | null | undefined): s is MediaListStatus => Object.hasOwn(STATUS, s ?? '');
export function slotState(entry: Pick<MediaList, 'status'> | null | undefined, known = true): SlotState {
  if (entry) return listed(entry.status) ? 'listed' : 'unknown';
  return known ? 'absent' : 'unknown';
}

// The list slot on a gacha result: the status a show already has on your list, or "+ Planning" only when the show is
// confirmed absent. Unknown gets no add, only a button to check again. `busy` greys the buttons while a check runs.
export function planSlot(id: number, entry: Pick<MediaList, 'status'> | null | undefined, canWrite: boolean | undefined, known = true, busy = false): string {
  const state = slotState(entry, known);
  if (state === 'listed' && listed(entry?.status)) return `<span class="tag s-${esc(entry.status)}">${esc(STATUS[entry.status])}</span>`;
  if (!canWrite) return '';
  const off = busy ? ' disabled' : '';
  return state === 'absent'
    ? `<button class="tag add" data-plan="${+id}"${off}>+ Planning</button>`
    : `<button class="tag" data-recheck="${+id}" title="Couldn't check your list, so adding is off for now"${off}>↻ Check list</button>`;
}

// ---- saving what the page showed ------------------------------------------------------------------------------
// A page shows your list as it was when it loaded; another tab or app may have changed it since. A save built
// from that view (+ Planning on a show that "isn't on your list", +1 from an old episode count) could then undo
// what you did elsewhere, e.g. move a Completed show back to Planning. So every change is checked at the click:
// one fresh lookup for all of them, asked as the account that's signed in (Viewer must still be the rider this page
// shows), then one save, sent once, of only the changes whose entry is still exactly what the page showed.

// The entry the page showed is still the entry on AniList: both absent, or same status and progress.
export const unchanged = (seen: Pick<MediaList, 'status' | 'progress'> | null | undefined, now: Pick<MediaList, 'status' | 'progress'> | null | undefined): boolean => (seen ? !!now && now.status === seen.status && (now.progress ?? 0) === (seen.progress ?? 0) : !now);

// items: [{ id, seen, change }]: seen = the entry the page showed (undefined: not on your list), change = the
// fields to save. current(): false once the caller no longer wants this answer (checked after the lookup).
// Resolves to {
//   saved:   Map(id -> entry as AniList saved it),
//   changed: Map(id -> entry now, null if it's gone): not what the page showed, so not saved,
//   unknown: [ids] not saved because the list couldn't be checked or the account changed, or saved-or-not after
//            an error (error says which),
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
export interface Item { id: number; seen: Pick<MediaList, 'status' | 'progress'> | null | undefined; change: Omit<EntryChange, 'mediaId'> }
export interface Deps { identity?: () => Identity | undefined; lookup?: Lookup; save?: Save; current?: () => boolean; room?: (n: number) => Promise<void> }
export type SavedEntry = Partial<Entry> & { mediaId: number | string };
export interface Checked {
  saved: Map<number, SavedEntry>; changed: Map<number, Entry | null>; unknown: number[];
  rateLimited: boolean; readOnly: boolean; stale: boolean; accountChanged: boolean; error: Error | null;
}
let turn: Promise<unknown> = Promise.resolve();
export function saveChecked(items: Item[], deps: Deps = {}): Promise<Checked> {
  const as = (deps.identity || identity)();
  const run = turn.then(() => checkAndSave(items, deps, as));
  turn = run.catch(() => {});
  return run;
}
async function checkAndSave(items: Item[], { identity: who = identity, lookup = listedStatus, save = saveEntries, current = () => true, room = reserve }: Deps, as: Identity | undefined): Promise<Checked> {
  const out: Checked = { saved: new Map(), changed: new Map(), unknown: [], rateLimited: false, readOnly: false, stale: false, accountChanged: false, error: null };
  const ids = items.map(x => x.id);
  if (!items.length) return out;
  if (!as) { out.unknown = ids; return out; } // can't tell who clicked
  if (!as.canWrite) { out.readOnly = true; return out; }
  const moved = () => { const now = who(); return now?.riderId !== as.riderId || now?.account !== as.account; };
  const drop = () => { out.accountChanged = true; out.unknown = ids; return out; };
  if (moved()) return drop(); // switched while this waited its turn
  await room(2); // the check and its save
  if (moved()) return drop(); // switched while waiting for rate-limit room
  const mine = await lookup({ id: as.riderId, canWrite: true }, ids, undefined, { viewer: true, fresh: true, reserved: true });
  if (!current()) { out.stale = true; return out; }
  // nothing is awaited between this check and the save call, so the save goes out as the account just checked
  if (moved()) return drop();
  if (!mine) { out.unknown = ids; return out; }
  const go: Item[] = [];
  for (const x of items) if (unchanged(x.seen, mine.get(x.id))) go.push(x); else out.changed.set(x.id, mine.get(x.id) ?? null);
  if (!go.length) return out;
  try {
    // one attempt, now: a resend after a rate-limit wait would act on a check that may no longer hold
    const d = await save(go.map(x => ({ mediaId: x.id, ...x.change })), { retry: false, reserved: true });
    // AniList's answer for each entry, or (no status in it) what was asked for
    go.forEach((x, i) => { const e = d?.[`m${i}`]; out.saved.set(x.id, e?.status ? { ...e, mediaId: e.mediaId ?? x.id } : { mediaId: x.id, ...x.change }); });
  } catch (err) {
    if (err instanceof RateLimited) { out.rateLimited = true; return out; }
    out.error = err instanceof Error ? err : new Error(String(err));
    // a batch AniList only partly saved (a test's stand-in save may throw a plain error with saved on it)
    const ok = new Set<number>(err instanceof PartialSave ? err.saved : (err as { saved?: number[] } | null)?.saved || []);
    for (const x of go) if (ok.has(x.id)) out.saved.set(x.id, { mediaId: x.id, ...x.change }); else out.unknown.push(x.id);
  }
  return out;
}

// "Add to Planning" for shows the page showed as not on your list.
export const addToPlanning = (ids: number[], deps?: Deps): Promise<Checked> => saveChecked(ids.map(id => ({ id, seen: undefined, change: { status: 'PLANNING' } })), deps);

// An entry in words, for "it changed somewhere else" notes: "Watching, ep 5" / "not on your list".
export const describeEntry = (e: Pick<MediaList, 'status' | 'progress'> | null | undefined): string => (e ? `${(e.status && STATUS[e.status]) || 'on your list'}, ep ${e.progress ?? 0}` : 'not on your list');

// Why a single checked save didn't happen (when it wasn't saved and the entry hadn't changed).
export const ACCOUNT_CHANGED = 'You signed in as a different AniList account since that click, so nothing was saved.';
export function notSaved(r: Checked): string {
  if (r.accountChanged) return ACCOUNT_CHANGED;
  if (r.rateLimited) return 'AniList is busy right now, so nothing was saved. Try again in a moment.';
  if (r.error) return r.error.message;
  if (r.readOnly) return 'Log in with AniList on My pass to change your list.';
  return "Couldn't check your list just now, so nothing was saved. Try again in a moment.";
}

// What happened, in a sentence: "Added 3 to Planning; 2 were already on your list."
export function planReport(r: Checked, asked: number): string {
  if (r.accountChanged) return ACCOUNT_CHANGED;
  if (r.rateLimited) return 'AniList is busy right now, so nothing was added. Try again in a moment.';
  if (r.readOnly) return 'Log in with AniList on My pass to add shows to your list.';
  const added = r.saved.size, listed = r.changed.size, missed = r.unknown.length;
  if (!added && !listed && missed && !r.error) return "Couldn't check your list, so nothing was added. Try again in a moment.";
  if (!added && listed && !missed) return listed === 1 && asked === 1 ? "It's already on your list, so nothing was changed." : `${listed !== asked ? listed : listed === 2 ? 'Both' : `All ${listed}`} ${listed === 1 ? 'was' : 'were'} already on your list, so nothing was added.`;
  const parts: string[] = [];
  if (added) parts.push(added === 1 && asked === 1 ? 'Added to Planning' : `Added ${added} to Planning`);
  if (listed) parts.push(`${listed} ${listed === 1 ? 'was' : 'were'} already on your list`);
  if (missed) parts.push(`${missed} didn't go through${r.error ? ` (${String(r.error.message).replace(/\.$/, '')})` : ''}; try again`);
  return parts.join('; ') + '.';
}

// Everything gacha knows about your list, one record per show, so every card of a show shows the same thing.
// What a card shows is only a hint: + Planning looks the show up again, fresh and checked against the signed-in
// account, and saves only if it's confirmed absent. Each lookup takes a per-show generation, and an answer that
// a newer lookup or a save has overtaken is dropped. An answer that comes back after the token changed counts
// as unknown.
//   rider(): the signed-in rider ({ id, canWrite }); token(): the current token; lookup/save: listedStatus/saveEntries.
export type AddResult = 'added' | 'rate-limited' | 'account-changed' | 'unknown' | 'busy' | SlotState;
export interface PlanBoard {
  state(id: number): SlotState;
  slot(id: number, canWrite: boolean | undefined): string;
  learn(ids: number[]): Promise<void>;
  recheck(id: number): Promise<SlotState | 'stale'>;
  add(id: number): Promise<AddResult>;
}
interface BoardDeps { rider?: () => Promise<Who | null>; token?: () => string | null; identity?: () => Identity | undefined; lookup?: Lookup; save?: Save }
export function planBoard({ rider = me, token: tok = token, identity: ident = identity, lookup = listedStatus, save = saveEntries }: BoardDeps = {}): PlanBoard {
  const info = new Map<number, { entry?: Pick<MediaList, 'status'> | null | undefined; known: boolean }>(), gens = new Map<number, number>(), busy = new Set<number>();
  const next = (id: number) => { const g = (gens.get(id) || 0) + 1; gens.set(id, g); return g; };
  const state = (id: number) => slotState(info.get(id)?.entry, info.get(id)?.known ?? false);
  const record = (id: number, mine: Map<number, Entry> | null, sameRider: boolean) => info.set(id, sameRider && mine ? { entry: mine.get(id), known: true } : { known: false });
  // who's signed in: null for nobody, undefined if that can't be read right now (me() rejects then)
  const who = (): Promise<Who | null | undefined> => Promise.resolve().then(rider).catch(() => undefined);
  const ask = async (ids: number[], opts?: LookupOptions) => { const u = await who(); return u === undefined ? null : lookup(u, ids, undefined, opts); };

  return {
    state,
    slot: (id, canWrite) => planSlot(id, info.get(id)?.entry, canWrite, info.get(id)?.known ?? false, busy.has(id)),

    // after a pull: what the list says about these shows (a hint for rendering)
    async learn(ids) {
      const t = tok(), g = new Map(ids.map(id => [id, next(id)]));
      const mine = await ask(ids);
      for (const id of ids) if (gens.get(id) === g.get(id)) record(id, mine, tok() === t);
    },

    // "Check list": 'stale' if a newer lookup overtook this one, else the show's state now
    async recheck(id) {
      const g = next(id), t = tok();
      const mine = await ask([id], { fresh: true }); // really ask again, not the page cache
      if (gens.get(id) !== g) return 'stale';
      record(id, mine, tok() === t);
      return state(id);
    },

    // "+ Planning": 'added' once saved; 'rate-limited' if AniList refused it for now (nothing saved); otherwise the
    // show's state now ('busy' if a save for it is already running)
    async add(id) {
      if (busy.has(id)) return 'busy';
      busy.add(id);
      try {
        const g = next(id);
        const r = await saveChecked([{ id, seen: undefined, change: { status: 'PLANNING' } }],
          { identity: ident, lookup, save, current: () => gens.get(id) === g });
        if (r.stale || r.readOnly) return state(id);
        if (r.changed.has(id)) { info.set(id, { entry: r.changed.get(id), known: true }); return state(id); } // never overwrite it
        if (r.accountChanged) { record(id, null, false); return 'account-changed'; }
        if (r.unknown.length && !r.error) { record(id, null, false); return 'unknown'; } // couldn't check
        next(id); // a save was attempted: anything asked before it is out of date now
        // refused: nothing was done, so + Planning again; the next click runs the whole check again
        if (r.rateLimited) { info.set(id, { known: true }); return 'rate-limited'; }
        if (r.error) { record(id, null, false); throw r.error; } // it may or may not have saved
        info.set(id, { entry: r.saved.get(id), known: true });
        return 'added';
      } finally { busy.delete(id); }
    },
  };
}
