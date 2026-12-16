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
//   never overwrite each other's. Storage refused or full: the change is kept in this page's memory instead, and
//   saving goes on as before.
import { identity, type Identity } from '../account/index.js';
import { AniListError, NotSent, RateLimited } from '../integrations/anilist/gql.js';
import { FIELDS, KEEP, expired, isListStatus, judge, provable, sentFields, type Field, type Fields, type Outcome, type Unconfirmed } from './unconfirmed-rules.js';

export const PREFIX = 'animetro.unconfirmed.';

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

/** A change a read settled: what it did, and the entry the read found (null: not on the list). */
export interface Settled { change: Unconfirmed; outcome: Outcome; now: Fields | null }
/** The changes one save is sending, until each one's fate is known. */
export interface Flight {
  /** How the save ended for `media`. Anything but unconfirmed crosses its change off. */
  settle(media: number, fate: Fate): void;
}
export interface Sending { media: number; sent: Fields; before: Fields | null }
export interface Changes {
  /** Right before a save goes out as `as`: one change for each item. Nothing is kept for an account that can't write. */
  sending(as: Identity | undefined, items: Sending[]): Flight;
  /**
   * A fresh read of `rider`'s list, asked at `askedAt` as that account with a confirmed login: `read` is the entries it
   * found, `absent` the shows it confirms aren't on the list, `fields` what it asked for. Settles the changes it shows
   * the outcome of (any that were over before it was asked), and returns them.
   */
  observe(rider: number, askedAt: number, read: ReadonlyMap<number, Fields>, absent: readonly number[], fields?: readonly Field[]): Settled[];
  /** The signed-in account's unconfirmed changes, oldest first: none unless it is signed in with a confirmed login. */
  list(who?: Identity): Unconfirmed[];
  /** Marks the automatic check of these changes as used (once each, ever); returns the ones this claimed. */
  claim(rider: number, ids: readonly string[]): Unconfirmed[];
  /** Forgets every change of `rider` (explicit Disconnect). Returns how many. */
  forget(rider: number): number;
  /** Calls `fn` with each change a read settles, and `changed()` whenever the changes kept here change. */
  on(fn: { settled?: (s: Settled) => void; changed?: () => void }): () => void;
}

export interface StoreDeps { storage?: () => Storage; now?: () => number; random?: () => string }
const hex = (): string => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');

// A stored change, checked field by field: anything this version didn't write (or that was tampered with) is dropped.
function parse(key: string, raw: string | null): Unconfirmed | null {
  if (!raw) return null;
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return null; }
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const int = (x: unknown): x is number => Number.isSafeInteger(x);
  const fields = (x: unknown): Fields | null => {
    if (!x || typeof x !== 'object') return null;
    const f = x as Record<string, unknown>, out: Fields = {};
    if (f['status'] != null) { if (!isListStatus(f['status'] as string)) return null; out.status = f['status'] as Fields['status']; }
    if (f['progress'] != null) { if (!int(f['progress'])) return null; out.progress = f['progress']; }
    if (f['score'] != null) { if (typeof f['score'] !== 'number' || !Number.isFinite(f['score'])) return null; out.score = f['score']; }
    return out;
  };
  const sent = fields(o['sent']), before = o['before'] === null ? null : fields(o['before']);
  if (typeof o['id'] !== 'string' || !int(o['rider']) || !int(o['media']) || !int(o['at']) || !int(o['until']) || !sent) return null;
  if (o['before'] !== null && !before) return null; // unreadable, not "not on the list"
  if (o['end'] != null && !int(o['end'])) return null;
  if (o['auto'] != null && !int(o['auto'])) return null;
  if (key !== keyOf(o['rider'], o['id']) || !sentFields({ sent }).length) return null;
  return { id: o['id'], rider: o['rider'], media: o['media'], sent, before, at: o['at'], until: o['until'],
    ...(o['end'] != null ? { end: o['end'] } : {}), ...(o['auto'] != null ? { auto: o['auto'] } : {}) };
}
const keyOf = (rider: number, id: string): string => `${PREFIX}${rider}.${id}`;
const pick = (f: Fields | null | undefined): Fields | null => (f ? Object.fromEntries(FIELDS.filter(k => f[k] !== undefined).map(k => [k, f[k]])) : null);

/** The unconfirmed changes kept in `storage` (one per page normally; a test makes one per stand-in tab). */
export function unconfirmedStore({ storage = () => localStorage, now = Date.now, random = hex }: StoreDeps = {}): Changes {
  const memory = new Map<string, Unconfirmed>(); // changes the storage refused, kept for this page only
  const flying = new Set<string>(); // keys of this page's changes still on their way
  const listeners = new Set<{ settled?: (s: Settled) => void; changed?: () => void }>();
  const tell = (settled: Settled[]): void => {
    // after the caller is done: a save goes out right after sending(), with nothing awaited in between
    queueMicrotask(() => { for (const l of listeners) { for (const s of settled) l.settled?.(s); l.changed?.(); } });
  };

  const read = (key: string): Unconfirmed | null => {
    let raw: string | null = null;
    try { raw = storage().getItem(key); } catch { /* refused: only memory */ }
    return parse(key, raw) ?? memory.get(key) ?? null;
  };
  const write = (c: Unconfirmed): void => {
    const key = keyOf(c.rider, c.id);
    try { storage().setItem(key, JSON.stringify(c)); memory.delete(key); } catch { memory.set(key, c); }
  };
  const remove = (key: string): void => {
    memory.delete(key);
    try { storage().removeItem(key); } catch { /* refused: nothing was kept there */ }
  };
  // Every change kept, after dropping the expired and the unreadable (any account's: they are of no use to anyone).
  const all = (): Unconfirmed[] => {
    const keys = new Set(memory.keys());
    try { const s = storage(); for (let i = s.length; i--;) { const k = s.key(i); if (k?.startsWith(PREFIX)) keys.add(k); } } catch { /* memory only */ }
    const out: Unconfirmed[] = [], t = now();
    for (const k of keys) {
      const c = read(k);
      if (!c || expired(c, t)) remove(k); else out.push(c);
    }
    return out.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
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

  return {
    sending(as, items) {
      const rider = as?.canWrite ? as.riderId : null;
      if (rider == null || !items.length) return { settle() {} };
      const at = now(), mine = new Map<number, Unconfirmed>();
      for (const x of items) {
        const sent = pick(x.sent);
        if (!sent || !sentFields({ sent }).length) continue;
        const c: Unconfirmed = { id: random(), rider, media: x.media, sent, before: pick(x.before), at, until: at + KEEP };
        write(c);
        flying.add(keyOf(rider, c.id));
        mine.set(x.media, c);
      }
      if (mine.size) tell([]);
      return {
        settle(media, fate) {
          const c = mine.get(media);
          if (!c) return;
          mine.delete(media);
          const key = keyOf(c.rider, c.id);
          flying.delete(key);
          const kept = read(key); // gone if Disconnect forgot it meanwhile: never written back
          if (fate === 'saved' || fate === 'unconfirmed') supersede(c);
          if (fate !== 'unconfirmed') remove(key);
          else if (kept) write({ ...kept, end: now() });
          tell([]);
        },
      };
    },

    observe(rider, askedAt, entries, absent, fields = FIELDS) {
      const gone = new Set(absent), out: Settled[] = [];
      for (const c of all()) {
        if (c.rider !== rider || flying.has(keyOf(c.rider, c.id)) || !provable(c, askedAt)) continue;
        const entry = entries.get(c.media) ?? (gone.has(c.media) ? null : undefined);
        if (entry === undefined) continue;
        const outcome = judge(c, entry, fields);
        if (!outcome) continue;
        remove(keyOf(c.rider, c.id));
        out.push({ change: c, outcome, now: entry && pick(Object.fromEntries(fields.map(k => [k, entry[k]]))) });
      }
      if (out.length) tell(out);
      return out;
    },

    list(who = identity()) {
      if (!who?.canWrite || who.riderId == null) return [];
      return all().filter(c => c.rider === who.riderId);
    },

    claim(rider, ids) {
      const want = new Set(ids), out: Unconfirmed[] = [], t = now();
      for (const c of all()) {
        // one of this page's saves still on its way: whatever a read found now, it couldn't settle it (observe())
        if (c.rider !== rider || !want.has(c.id) || c.auto != null || flying.has(keyOf(c.rider, c.id))) continue;
        const claimed = { ...c, auto: t };
        write(claimed);
        out.push(claimed);
      }
      if (out.length) tell([]);
      return out;
    },

    forget(rider) {
      const mine = all().filter(c => c.rider === rider);
      for (const c of mine) remove(keyOf(c.rider, c.id));
      if (mine.length) tell([]);
      return mine.length;
    },

    on(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  };
}

/** This page's unconfirmed changes, in localStorage. */
export const changes: Changes = unconfirmedStore();
