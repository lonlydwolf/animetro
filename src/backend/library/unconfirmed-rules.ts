// What a list change AniList never confirmed can turn out to have done, and when a read of your list is allowed to say.
// No storage and no requests: unconfirmed.ts keeps the changes, reconcile.ts checks them.
import type { MediaListStatus } from '../integrations/anilist/types.js';

// The statuses AniList has for a list entry (typed as a record, so a new status can't be left out).
const KNOWN: Readonly<Record<MediaListStatus, true>> = { CURRENT: true, PLANNING: true, COMPLETED: true, DROPPED: true, PAUSED: true, REPEATING: true };
export const isListStatus = (s: string | null | undefined): s is MediaListStatus => Object.hasOwn(KNOWN, s ?? '');

/** The fields of a list entry that a save sets. */
export interface Fields { status?: MediaListStatus | null; progress?: number | null; score?: number | null }
export type Field = keyof Fields;
export const FIELDS: readonly Field[] = ['status', 'progress', 'score'];

/**
 * One change whose save went out and was never confirmed, as this browser keeps it. Only what's needed to find out what
 * it did: which account, which show, the values sent and the ones it replaced, and when. Never a token or an answer.
 */
export interface Unconfirmed {
  readonly id: string; // this record
  readonly rider: number; // the AniList account (user id) the save went out as: only that account ever sees or checks it
  readonly media: number; // the show
  readonly sent: Fields; // what the save asked AniList to set
  readonly before: Fields | null; // the entry as it was checked or shown when the save went out; null: not on the list
  readonly at: number; // when it went out (ms since 1970)
  readonly end?: number; // when its request ended without an answer to read; missing while on its way, or if its page closed first
  readonly auto?: number; // when its one automatic check was claimed (see reconcile.ts); never cleared
  readonly until: number; // at + KEEP: forgotten then, found out or not. Nothing moves it
}

/** How long an unconfirmed change is kept at most. */
export const KEEP = 7 * 24 * 60 * 60_000;
/**
 * A save whose page closed before its answer came is over by then, at the latest, wherever it got to. With Web Locks,
 * another page knows whether the save's page is still waiting (unconfirmed.ts, FLIGHT_LOCK) and never takes one still on
 * its way for over. Without them it can't tell a closed page from one still waiting, so a save that takes longer than
 * this in a page that's still open could be checked while on its way, and called not saved just before it lands.
 */
export const FLIGHT = 2 * 60_000;
/** Once a change can be checked, the reads a page makes anyway get this long to settle it before its automatic check. */
export const SETTLE = 10_000;

/** The earliest moment a read may have left and still show what the change did: after its request was over. */
export const checkableFrom = (c: Pick<Unconfirmed, 'at' | 'end'>): number => c.end ?? c.at + FLIGHT;
/** A read asked at `askedAt` left after the change was over, so the entry it found is what the change left. */
export const provable = (c: Pick<Unconfirmed, 'at' | 'end'>, askedAt: number): boolean => askedAt >= checkableFrom(c);
export const expired = (c: Pick<Unconfirmed, 'until'>, now: number): boolean => now >= c.until;
/** When the change's automatic check is due: never once it was claimed, whatever became of it. */
export const dueAt = (c: Pick<Unconfirmed, 'at' | 'end' | 'auto'>): number => (c.auto == null ? checkableFrom(c) + SETTLE : Infinity);

/** The fields a change sets. */
export const sentFields = (c: Pick<Unconfirmed, 'sent'>): Field[] => FIELDS.filter(k => c.sent[k] != null);
const readable = (k: Field, v: unknown): boolean => (k === 'status' ? isListStatus(v as string) : k === 'progress' ? Number.isInteger(v) : typeof v === 'number' && Number.isFinite(v));
// progress and score: AniList's "none" is 0, and a score is a float in the rider's own format
const same = (k: Field, a: unknown, b: unknown): boolean => (k === 'status' ? a === b : Math.abs(((a as number | null) ?? 0) - ((b as number | null) ?? 0)) < 1e-9);

// saved: the entry has every value the change sent. not-saved: it still has every value the change replaced. differs:
// neither, so something else wrote to it (another tab, app or device); what it has now is the list's, and nothing here
// writes over it.
export type Outcome = 'saved' | 'not-saved' | 'differs';
/**
 * What a read of the change's entry says it did: `entry` is the entry found (null: the read confirmed the show isn't on
 * the list), `fields` what the read asked for. null when the read can't tell: it didn't ask for a field the change
 * sent, or one of them came back missing or unreadable. The read must have left after the change was over (provable()).
 */
export function judge(c: Pick<Unconfirmed, 'sent' | 'before'>, entry: Fields | null, fields: readonly Field[] = FIELDS): Outcome | null {
  const keys = sentFields(c);
  if (!keys.length || !keys.every(k => fields.includes(k))) return null;
  if (entry === null) return c.before ? 'differs' : 'not-saved'; // gone, or still not there
  if (!keys.every(k => readable(k, entry[k]))) return null;
  if (keys.every(k => same(k, entry[k], c.sent[k]))) return 'saved';
  const { before } = c;
  if (before && keys.every(k => before[k] !== undefined && same(k, entry[k], before[k]))) return 'not-saved';
  return 'differs';
}
