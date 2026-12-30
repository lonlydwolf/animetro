// The list changes AniList never confirmed, kept in this browser so they can still be found out about after the page that
// made them is gone: a reload, a closed tab, a restart, a login that expired. Every save of a status, progress or score
// is written down here right before it goes out, and crossed off as soon as its answer says what happened. What is left
// is a change that may or may not be on AniList: its answer was lost, unreadable, or never came because its page closed.
//
// - Per account: each change belongs to the AniList account (user id) it went out as, and is only listed for, checked as
//   or settled by that same account, signed in with a login AniList confirmed (never a username, never anyone else).
//   Logging in again as the same account finds its changes again; another account never sees them.
// - Minimal: the show, the values sent and the ones they replaced, and when. No token, title or answer.
// - Never a queue: nothing here sends anything. A change is settled by a fresh read of the list as its account, asked
//   after its request was over (observe()), and then forgotten at once. One AniList never confirmed is forgotten after
//   KEEP (7 days) whatever happened; checking it doesn't extend that.
// - Explicit Disconnect forgets the account's changes (forget()); a login that expires keeps them.
// - Several tabs share them: each change is its own key, written whole, so tabs adding or settling different changes
//   never overwrite each other's. Tabs see each other's writes a moment late, so what must never be undone by a tab
//   that hasn't seen it yet is its own mark, written once and never rewritten: a change's automatic check being used
//   (CHECKED, kept as long as the change could be, even settled), a change a read settled (DONE: written back late by
//   the page that sent it, it doesn't count; kept as long as the change could be), and Disconnect (FORGOTTEN: no change
//   of the account from before it counts, even one a late answer writes back; kept KEEP, as long as any of those could
//   be).
// - A save still on its way holds a Web Lock (FLIGHT_LOCK) until its answer is in; the browser lets go of it when its
//   page closes. So another page can tell a save still on its way, however long it takes, from one whose page is gone
//   (refresh()), and never takes the first for over. Without Web Locks, a save is taken for over FLIGHT after it went
//   out (unconfirmed-rules.ts).
// - What a read settled is told to the browser's other open tabs too (TABS), in memory only, so a page showing that
//   change can say what became of it. Nothing of it is stored, and a tab signed in as anyone else drops it.
// - Storage refused or full: the change (or mark) is kept in this page's memory instead, and saving goes on as before.
import { identity, type Identity } from '../account/index.js';
import { AniListError, NotSent, RateLimited } from '../integrations/anilist/gql.js';
import { FIELDS, KEEP, expired, isListStatus, judge, provable, sentFields, type Field, type Fields, type Outcome, type Unconfirmed } from './unconfirmed-rules.js';

export const PREFIX = 'animetro.unconfirmed.';
// Marks, as {at, until}: made at, dropped at until.
export const CHECKED = 'animetro.unconfirmed-checked.'; // + rider.id: when the change's automatic check was claimed
export const FORGOTTEN = 'animetro.unconfirmed-forgotten.'; // + rider: when Disconnect forgot the account's changes
export const DONE = 'animetro.unconfirmed-done.'; // + rider.id: when a read settled the change
/** + rider.id: the Web Lock a save holds while it is on its way. */
export const FLIGHT_LOCK = 'animetro.unconfirmed-flight.';
/** How long a save's lock may take to be granted after it goes out: one sent this close to a look counts as on its way. */
const GRANT = 1000;
interface Mark { at: number; until: number }

/** How a save ended for one change: AniList confirmed it, refused it, it was never sent, or nobody can say. */
export type Fate = 'saved' | 'refused' | 'unsent' | 'unconfirmed';
/**
 * What an error from a save says about whether AniList did it. Refused: AniList turned it away (a 429, or an answer whose
 * every error is a 4xx: a bad login, a show it doesn't have, a value it won't take). Unsent: it never left this page.
 * Anything else (no connection, a cut-off or unreadable answer, a 5xx) may come after AniList ran it: unconfirmed.
 */
export function fateOf(err: unknown): Exclude<Fate, 'saved'> {
  if (err instanceof NotSent) return 'unsent';
  if (err instanceof RateLimited) return 'refused';
  if (err instanceof AniListError && err.statuses.length && err.statuses.every(s => s != null && s >= 400 && s < 500)) return 'refused';
  return 'unconfirmed';
}

/**
 * A change a read settled: what it did, and the entry the read found (null: not on the list). auto: nobody
 * asked: the one automatic check found out, or a list a page loads anyway, which spares that check its request.
 */
export interface Settled { change: Unconfirmed; outcome: Outcome; now: Fields | null; auto?: true }
/** The changes one save is sending, until each one's fate is known. */
export interface Flight {
  /** How the save ended for `media`. Anything but unconfirmed crosses its change off. */
  settle(media: number, fate: Fate): void;
}
/**
 * What happened to an account's changes while a read of its list was on its way, without that read: it may have seen the
 * list before or after any of it, and nothing says which.
 */
export interface Overlap {
  /** Changes made meanwhile, still on their way from another tab when it was asked, or settled or replaced meanwhile. */
  changes: Unconfirmed[];
  /** The ids of those another read settled. One made and settled meanwhile, unheard of here, is only known by this. */
  settled: ReadonlySet<string>;
}
export interface Sending { media: number; sent: Fields; before: Fields | null }
export interface Changes {
  /** Right before a save goes out as `as`: one change for each item. Nothing is kept for an account that can't write. */
  sending(as: Identity | undefined, items: Sending[]): Flight;
  /**
   * A fresh read of `rider`'s list, asked at `askedAt` as that account with a confirmed login: `read` is the entries it
   * found, `absent` the shows it confirms aren't on the list, `fields` what it asked for. Settles the changes it shows
   * the outcome of (any that were over before it was asked), and returns them. auto: nobody asked for it (Settled).
   */
  observe(rider: number, askedAt: number, read: ReadonlyMap<number, Fields>, absent: readonly number[], fields?: readonly Field[], auto?: boolean): Settled[];
  /**
   * Call it right before a read of `rider`'s list is asked, and what it returns once the read was observe()d, with what
   * that settled. It goes by what this browser keeps, and by what other tabs were seen to write down meanwhile: a save
   * AniList confirmed leaves nothing behind. That is listened for only until then, and kept in memory only. A tab may be
   * told late of one that was over before the read was asked. Nothing says so, so it counts too: at worst that costs the
   * rider one Check list, where leaving it out could cost a change.
   */
  overlap(rider: number): (mine: readonly Settled[]) => Overlap;
  /** The signed-in account's unconfirmed changes, oldest first: none unless it is signed in with a confirmed login. */
  list(who?: Identity): Unconfirmed[];
  /** Marks the automatic check of these changes as used (once each, ever); returns the ones this claimed. */
  claim(rider: number, ids: readonly string[]): Unconfirmed[];
  /**
   * Whether `c` is a save still on its way (no read can settle it, nor a claim take it, yet): 'here', one of this page's;
   * 'elsewhere', another page's, as of the last refresh(), or sent since it looked (the look can't say); null: it is over
   * (or its page is gone).
   */
  flying(c: Unconfirmed): 'here' | 'elsewhere' | null;
  /** Finds out which saves other pages still have on their way. Call it before a read that may settle changes is asked. */
  refresh(): Promise<void>;
  /** Forgets every change of `rider` (explicit Disconnect). Returns how many. */
  forget(rider: number): number;
  /**
   * Calls `settled()` with each change of the signed-in account a read settles, here or in another open tab, and
   * `changed()` whenever the changes kept here change.
   */
  on(fn: { settled?: (s: Settled) => void; changed?: () => void }): () => void;
}

/** The part of Web Locks this uses. */
export interface FlightLocks {
  request(name: string, callback: () => Promise<void>): Promise<unknown>;
  query(): Promise<{ held?: { name?: string }[] }>;
}
/** How tabs tell each other what a read settled (the part of BroadcastChannel this uses). */
export interface Tabs { post(settled: Settled[]): void; hear(fn: (data: unknown) => void): void }
export interface StoreDeps { storage?: () => Storage; now?: () => number; random?: () => string; locks?: FlightLocks | null; tabs?: Tabs | null; listen?: typeof storedElsewhere | null; identity?: () => Identity | undefined }
export const TABS = 'animetro.unconfirmed.settled';
function otherTabs(): Tabs | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  let channel: BroadcastChannel;
  try { channel = new BroadcastChannel(TABS); } catch { return null; } // Firefox refuses it along with storage
  (channel as { unref?: () => void }).unref?.(); // Node's keeps the process running otherwise (the tests)
  return { post: s => channel.postMessage(s), hear: fn => { channel.onmessage = e => fn(e.data); } };
}
/** Calls fn when another tab adds or settles a change. */
export function storedElsewhere(fn: (e: Pick<StorageEvent, 'key' | 'newValue'>) => void): () => void {
  const on = (e: StorageEvent): void => { if (e.key === null || e.key.startsWith(PREFIX)) fn(e); };
  addEventListener('storage', on);
  return () => removeEventListener('storage', on);
}
const webLocks = (): FlightLocks | null => (typeof navigator !== 'undefined' && navigator.locks ? navigator.locks : null);
const hex = (): string => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');

const int = (x: unknown): x is number => Number.isSafeInteger(x);
function fields(x: unknown): Fields | null {
  if (!x || typeof x !== 'object') return null;
  const f = x as Record<string, unknown>, out: Fields = {};
  if (f['status'] != null) { if (!isListStatus(f['status'] as string)) return null; out.status = f['status'] as Fields['status']; }
  if (f['progress'] != null) { if (!int(f['progress'])) return null; out.progress = f['progress']; }
  if (f['score'] != null) { if (typeof f['score'] !== 'number' || !Number.isFinite(f['score'])) return null; out.score = f['score']; }
  return out;
}
// A stored change, checked field by field: anything this version didn't write (or that was tampered with) is dropped.
function parse(key: string, raw: string | null): Unconfirmed | null {
  if (!raw) return null;
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return null; }
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const sent = fields(o['sent']), before = o['before'] === null ? null : fields(o['before']);
  if (typeof o['id'] !== 'string' || !int(o['rider']) || !int(o['media']) || !int(o['at']) || !int(o['until']) || !sent) return null;
  if (o['before'] !== null && !before) return null; // unreadable, not "not on the list"
  if (o['end'] != null && !int(o['end'])) return null;
  if (key !== keyOf(o['rider'], o['id']) || !sentFields({ sent }).length) return null;
  return { id: o['id'], rider: o['rider'], media: o['media'], sent, before, at: o['at'], until: o['until'],
    ...(o['end'] != null ? { end: o['end'] } : {}) };
}
const keyOf = (rider: number, id: string): string => `${PREFIX}${rider}.${id}`;
const checkedKey = (rider: number, id: string): string => `${CHECKED}${rider}.${id}`;
const doneKey = (rider: number, id: string): string => `${DONE}${rider}.${id}`;
// What another tab said it settled, checked the same way (another version of the app may be open there).
function settledThere(x: unknown): Settled | null {
  const s = x as Partial<Settled> | null | undefined, c = s?.change, outcome = s?.outcome;
  const change = c && parse(keyOf(c.rider, c.id), JSON.stringify(c)), now = s?.now === null ? null : fields(s?.now);
  if (!change || (s?.now !== null && !now) || (outcome !== 'saved' && outcome !== 'not-saved' && outcome !== 'differs')) return null;
  return { change, outcome, now, ...(s?.auto === true ? { auto: true } : {}) };
}
const pick = (f: Fields | null | undefined): Fields | null => (f ? Object.fromEntries(FIELDS.filter(k => f[k] !== undefined).map(k => [k, f[k]])) : null);

/** The unconfirmed changes kept in `storage` (one per page normally; a test makes one per stand-in tab). */
export function unconfirmedStore({ storage = () => localStorage, now = Date.now, random = hex, locks = webLocks(), tabs = null, listen = null, identity: who = identity }: StoreDeps = {}): Changes {
  const memory = new Map<string, Unconfirmed>(); // changes the storage refused, kept for this page only
  const marks = new Map<string, Mark>(); // CHECKED and FORGOTTEN marks this page made, written down or not
  const flying = new Set<string>(); // keys of this page's changes still on their way
  const holding = new Map<string, () => void>(), landed = new Set<string>(); // their Web Locks: held, or let go of before granted
  // the changes other pages had on their way at the last refresh(), and when it looked (undefined: never, or no Web Locks)
  let elsewhere = new Set<string>(), looked: number | undefined;
  // when a look first found one of those gone: a read asked before then may have left while it was still on its way,
  // however late that read is answered, so it says nothing about it (observe())
  const landedBy = new Map<string, number>();
  const away = (c: Unconfirmed): 'here' | 'elsewhere' | null => {
    const key = keyOf(c.rider, c.id);
    if (flying.has(key)) return 'here';
    if (c.end != null || looked === undefined) return null;
    // held then, or sent too close to that look (or after it, while a read waited for rate-limit room) to say
    return elsewhere.has(key) || c.at >= looked - GRANT ? 'elsewhere' : null;
  };
  const listeners = new Set<{ settled?: (s: Settled) => void; changed?: () => void }>();
  const tell = (settled: Settled[]): void => {
    // after the caller is done: a save goes out right after sending(), with nothing awaited in between
    queueMicrotask(() => { for (const l of listeners) { for (const s of settled) l.settled?.(s); l.changed?.(); } });
  };

  const mine = (rider: number): boolean => { const now = who(); return !!now?.canWrite && now.riderId === rider; };

  const raw = (key: string): string | null => { try { return storage().getItem(key); } catch { return null; } };
  const read = (key: string): Unconfirmed | null => parse(key, raw(key)) ?? memory.get(key) ?? null;
  const write = (c: Unconfirmed): void => {
    const key = keyOf(c.rider, c.id);
    try { storage().setItem(key, JSON.stringify(c)); memory.delete(key); } catch { memory.set(key, c); }
  };
  const remove = (key: string): void => {
    memory.delete(key);
    marks.delete(key);
    try { storage().removeItem(key); } catch { /* refused: nothing was kept there */ }
  };
  // A mark, as storage has it, or this page if storage doesn't (the later, if both do), or null.
  const mark = (key: string): Mark | null => {
    let stored: Mark | null = null;
    try {
      const v = JSON.parse(raw(key) ?? 'null') as Partial<Mark> | null;
      if (Number.isSafeInteger(v?.at) && Number.isSafeInteger(v?.until)) stored = { at: v!.at!, until: v!.until! };
    } catch { /* unreadable: none */ }
    const mine = marks.get(key) ?? null;
    return !stored ? mine : !mine || stored.at >= mine.at ? stored : mine;
  };
  /** Makes a mark; false when only this page's memory has it. */
  const put = (key: string, m: Mark): boolean => {
    marks.set(key, m);
    try { storage().setItem(key, JSON.stringify(m)); return true; } catch { return false; }
  };
  // Every change kept, after dropping the expired, the unreadable and the forgotten (any account's: they are of no use to
  // anyone), each with when its automatic check was claimed; and the marks KEEP has passed for.
  const all = (): Unconfirmed[] => {
    const keys = new Set([...memory.keys(), ...marks.keys()]);
    try { const s = storage(); for (let i = s.length; i--;) { const k = s.key(i); if (k?.startsWith(PREFIX) || k?.startsWith(CHECKED) || k?.startsWith(FORGOTTEN) || k?.startsWith(DONE)) keys.add(k); } } catch { /* memory only */ }
    const out: Unconfirmed[] = [], t = now();
    for (const k of keys) {
      if (!k.startsWith(PREFIX)) { const m = mark(k); if (!m || expired(m, t)) remove(k); continue; }
      const c = read(k), gone = c && mark(`${FORGOTTEN}${c.rider}`);
      if (!c || expired(c, t) || (gone && c.at <= gone.at) || mark(doneKey(c.rider, c.id))) { remove(k); continue; }
      const auto = mark(checkedKey(c.rider, c.id));
      out.push(auto ? { ...c, auto: auto.at } : c);
    }
    return out.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  };
  // The changes of `rider` a read settled, as far as this browser still knows (DONE).
  const doneIds = (rider: number): Set<string> => {
    const prefix = `${DONE}${rider}.`, keys = [...marks.keys()];
    try { const s = storage(); for (let i = s.length; i--;) keys.push(s.key(i) ?? ''); } catch { /* memory only */ }
    return new Set(keys.filter(k => k.startsWith(prefix)).map(k => k.slice(prefix.length)));
  };
  // A newer change, confirmed or possibly saved, makes an older one of the same entry moot when it sets every field the
  // older one did: AniList's saves set absolute values, so the newer one is what's there (or what may be). Only changes
  // already over when the newer one went out: one still on its way could land after it.
  const supersede = (c: Unconfirmed): boolean => {
    const mine = sentFields(c);
    let any = false;
    for (const o of all()) {
      if (o.id === c.id || o.rider !== c.rider || o.media !== c.media || o.end == null || o.end > c.at) continue;
      if (sentFields(o).every(k => mine.includes(k))) { remove(keyOf(o.rider, o.id)); any = true; }
    }
    return any;
  };

  tabs?.hear(data => {
    const out = (Array.isArray(data) ? data : []).map(settledThere).filter((s): s is Settled => !!s && mine(s.change.rider));
    // storage shows this tab that change a moment longer, perhaps: it is settled here too
    for (const { change: c } of out) marks.set(doneKey(c.rider, c.id), { at: now(), until: c.until });
    if (out.length) tell(out);
  });

  return {
    sending(as, items) {
      const rider = as?.canWrite ? as.riderId : null;
      if (rider == null || !items.length) return { settle() {} };
      const at = now(), sent = new Map<number, Unconfirmed>();
      for (const x of items) {
        const values = pick(x.sent);
        if (!values || !sentFields({ sent: values }).length) continue;
        const c: Unconfirmed = { id: random(), rider, media: x.media, sent: values, before: pick(x.before), at, until: at + KEEP };
        write(c);
        const key = keyOf(rider, c.id);
        flying.add(key);
        // held until its answer is in (or its page closes): other pages then know it is still on its way
        void locks?.request(`${FLIGHT_LOCK}${rider}.${c.id}`, () => (landed.delete(key) ? Promise.resolve() : new Promise<void>(r => { holding.set(key, r); })))
          .catch(() => { /* no lock: other pages go by FLIGHT */ });
        sent.set(x.media, c);
      }
      if (sent.size) tell([]);
      return {
        settle(media, fate) {
          const c = sent.get(media);
          if (!c) return;
          sent.delete(media);
          const key = keyOf(c.rider, c.id);
          flying.delete(key);
          const let_go = holding.get(key);
          if (let_go) { holding.delete(key); let_go(); } else if (locks) landed.add(key);
          if (fate === 'saved' || fate === 'unconfirmed') supersede(c);
          const kept = read(key); // gone if Disconnect forgot it meanwhile: never written back (nor counted: FORGOTTEN)
          if (fate !== 'unconfirmed') remove(key);
          else if (kept) write({ ...kept, end: now() });
          tell([]);
        },
      };
    },

    observe(rider, askedAt, entries, absent, fields = FIELDS, auto = false) {
      const gone = new Set(absent), out: Settled[] = [];
      for (const c of all()) {
        if (c.rider !== rider || away(c) || !provable(c, askedAt) || (landedBy.get(keyOf(c.rider, c.id)) ?? 0) > askedAt) continue;
        const entry = entries.get(c.media) ?? (gone.has(c.media) ? null : undefined);
        if (entry === undefined) continue;
        const outcome = judge(c, entry, fields);
        if (!outcome) continue;
        remove(keyOf(c.rider, c.id));
        // settled for good: if the page that sent it writes it back late (it hadn't seen this yet), it doesn't count
        put(doneKey(c.rider, c.id), { at: now(), until: c.until });
        out.push({ change: c, outcome, now: entry && pick(Object.fromEntries(fields.map(k => [k, entry[k]]))), ...(auto ? { auto: true } : {}) });
      }
      if (out.length) { tell(out); tabs?.post(out); }
      return out;
    },

    overlap(rider) {
      const of = (): Map<string, Unconfirmed> => new Map(all().filter(c => c.rider === rider).map(c => [c.id, c]));
      const before = of(), done = doneIds(rider), flew = new Set([...before.values()].filter(c => away(c) === 'elsewhere').map(c => c.id));
      const written = new Map<string, Unconfirmed>(); // made, or their request over, in another tab meanwhile
      const off = listen?.(({ key, newValue }) => { const c = key && parse(key, newValue); if (c && c.rider === rider) written.set(c.id, c); });
      return mine => {
        off?.();
        const own = new Set(mine.map(s => s.change.id)), after = of(), t = now();
        // its request was over only meanwhile (without Web Locks, nothing else says it was on its way when this was asked)
        const ended = (id: string): boolean => before.get(id)?.end == null && after.get(id)?.end != null;
        return {
          changes: [...new Map([...before, ...written, ...after]).values()].filter(c => !own.has(c.id) && !expired(c, t) && (!before.has(c.id) || !after.has(c.id) || written.has(c.id) || flew.has(c.id) || ended(c.id))),
          settled: new Set([...doneIds(rider)].filter(id => !done.has(id) && !own.has(id))),
        };
      };
    },

    list(as = who()) {
      if (!as?.canWrite || as.riderId == null) return [];
      return all().filter(c => c.rider === as.riderId);
    },

    claim(rider, ids) {
      const want = new Set(ids), out: Unconfirmed[] = [], t = now();
      for (const c of all()) {
        // a save still on its way (this page's, or another's as of refresh()): no read could settle it yet (observe())
        if (c.rider !== rider || !want.has(c.id) || c.auto != null || away(c)) continue;
        // not written down, for a change storage has (whatever this page's memory has of it): another tab or the next start
        // would check it again, so this page doesn't (and won't try again: it has the mark in memory). One only this page
        // has (storage refused it) is claimed here.
        if (!put(checkedKey(c.rider, c.id), { at: t, until: c.until }) && raw(keyOf(c.rider, c.id)) != null) continue;
        out.push({ ...c, auto: t });
      }
      if (out.length) tell([]);
      return out;
    },

    flying: away,

    async refresh() {
      if (!locks) return;
      const t = now();
      try {
        const { held = [] } = await locks.query();
        const before = elsewhere;
        elsewhere = new Set(held.map(l => l.name ?? '').filter(n => n.startsWith(FLIGHT_LOCK)).map(n => PREFIX + n.slice(FLIGHT_LOCK.length)));
        looked = t;
        for (const key of before) if (!elsewhere.has(key) && !landedBy.has(key)) landedBy.set(key, t);
      } catch { elsewhere = new Set(); looked = undefined; /* can't tell: FLIGHT decides */ }
    },

    forget(rider) {
      const gone = all().filter(c => c.rider === rider);
      const t = now();
      put(`${FORGOTTEN}${rider}`, { at: t, until: t + KEEP });
      for (const c of gone) { remove(keyOf(c.rider, c.id)); remove(checkedKey(c.rider, c.id)); }
      if (gone.length) tell([]);
      return gone.length;
    },

    on(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  };
}

/** This page's unconfirmed changes, in localStorage. */
export const changes: Changes = unconfirmedStore({ tabs: otherTabs(), listen: storedElsewhere });
