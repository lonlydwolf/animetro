// What a page shows about your list and its saves: the status tag or "+ Planning" on a card, the sentences that
// say what a save did, and the gacha's per-show board. The checked save itself is backend/library.
import type { Media, MediaList } from '../../backend/integrations/anilist/types.js';
import { me, token, identity, type Identity } from '../../backend/account/index.js';
import { esc } from '../shell/escape.js';
import { STATUS } from '../shell/labels.js';
import { checkList, listedStatus, setsEntry, slotState, isListStatus, saveChecked, type Checked, type Entry, type Fields, type Lookup, type LookupOptions, type Rechecked, type Save, type SavedEntry, type Settled, type SlotState, type Who } from '../../backend/library/index.js';

// The list slot on a gacha result: the status a show already has on your list, or "+ Planning" only when the show is
// confirmed absent. Unknown gets no add, only a button to check again. `busy` greys the buttons while a check runs.
export function planSlot(id: number, entry: Pick<MediaList, 'status'> | null | undefined, canWrite: boolean | undefined, known = true, busy = false): string {
  const state = slotState(entry, known);
  if (state === 'listed' && isListStatus(entry?.status)) return `<span class="tag s-${esc(entry.status)}">${esc(STATUS[entry.status])}</span>`;
  if (!canWrite) return '';
  const off = busy ? ' disabled' : '';
  return state === 'absent'
    ? `<button class="tag add" data-plan="${+id}"${off}>+ Planning</button>`
    : `<button class="tag" data-recheck="${+id}" title="Couldn't check your list, so adding is off for now"${off}>↻ Check list</button>`;
}

// An entry in words, for "it changed somewhere else" notes: "Watching, ep 5" / "not on your list".
export const describeEntry = (e: Pick<MediaList, 'status' | 'progress'> | null | undefined): string => (e ? `${(e.status && STATUS[e.status]) || 'on your list'}, ep ${e.progress ?? 0}` : 'not on your list');

// After "completed", when AniList saved more episodes than its own total for the show: how many it has. "" otherwise.
export const pastTotal = (saved: Pick<MediaList, 'progress'> | undefined, m: Pick<Media, 'episodes'>): string =>
  (saved?.progress && saved.progress > (m.episodes || Infinity) ? ` at episode ${saved.progress}` : '');

// Why a single checked save didn't happen (when it wasn't saved and the entry hadn't changed).
export const ACCOUNT_CHANGED = 'You signed in as a different AniList account since that click, so nothing was saved.';
// `sent` is the change that was asked for. One AniList never confirmed isn't "not saved": it may be.
export function notSaved(r: Checked, sent: Fields): string {
  if (r.accountChanged) return ACCOUNT_CHANGED;
  if (r.rateLimited) return 'AniList is busy right now, so nothing was saved. Try again in a moment.';
  if (r.unconfirmed.length) return `AniList didn't confirm ${sent.status ? 'the change to ' : ''}${intended(sent)}, so it may or may not be saved. ${CHECK}`;
  if (r.refused.length) return `AniList didn't save that: ${why(r)}. Nothing was changed.`;
  if (r.readOnly) return 'Log in with AniList on My pass to change your list.';
  return "Couldn't check your list just now, so nothing was saved. Try again in a moment.";
}

const CHECK = 'Check list to see; nothing is sent again by itself.';
const why = (r: Checked): string => r.error?.message.replace(/\.$/, '') ?? 'no reason given';

// ---- a change AniList never confirmed (backend/library/unconfirmed.ts) -------------------------------------------
/** A score as the page writes it, in the rider's own format. */
export type ScoreWords = (score: number) => string | number;
// What a change set, in words: "episode 5", "Completed, ep 12", "Paused", "a score of 9", "no score".
export const intended = (sent: Fields, score: ScoreWords = String): string => [
  sent.status ? `${STATUS[sent.status]}${sent.progress != null ? `, ep ${sent.progress}` : ''}` : sent.progress != null ? `episode ${sent.progress}` : '',
  sent.score != null ? (sent.score ? `a score of ${score(sent.score)}` : 'no score') : '',
].filter(Boolean).join(' and ');
// The same as something a page offers to check: "Episode 5 may or may not be saved."
export const mayBe = (sent: Fields): string => { const w = intended(sent); return `${w.charAt(0).toUpperCase()}${w.slice(1)} may or may not be saved.`; };
// What AniList has for the show, of what the change was about: its entry, or its score.
const has = (sent: Fields, now: Fields, score: ScoreWords): string => (setsEntry({ sent })
  ? now.status === 'PLANNING' && !now.progress ? 'Planning' : describeEntry({ status: now.status ?? null, progress: now.progress ?? 0 })
  : now.score ? `a score of ${score(now.score)}` : 'no score');
// What a fresh read of your list found out about it: what AniList has, and if that isn't what you set, what you set.
export function foundOut({ change: { sent, before }, outcome, now }: { change: Pick<Settled['change'], 'sent'> & Partial<Pick<Settled['change'], 'before'>> } & Pick<Settled, 'outcome' | 'now'>, score: ScoreWords = String): string {
  if (outcome === 'saved') return `Saved: AniList has ${now ? has(sent, now, score) : intended(sent, score)}.`;
  if (outcome === 'not-saved') return now && !setsEntry({ sent }) && !now.score ? 'Not saved: AniList still has no score for it.' : now ? `Not saved: AniList ${before?.status && now.status && before.status !== now.status ? 'has' : 'still has'} ${has(sent, now, score)}, not ${intended(sent, score)}.` : "Not saved: it still isn't on your list.";
  return now ? `AniList has ${has(sent, now, score)} now, not your ${intended(sent, score).replace(/^an? /, '')}. It was left as it is.`
    : `It isn't on your list any more, so AniList doesn't have your ${intended(sent, score).replace(/^an? /, '')}. Nothing was changed.`;
}
type Listed = Pick<Fields, 'status' | 'progress'> | Pick<MediaList, 'status' | 'progress'> | null | undefined;
const inWords = (now: Listed): string => (now ? has({ progress: 0 }, now, String) : 'not on your list');
/** Whether two reads found the same entry (or both none). */
export const sameEntry = (a: Listed, b: Listed): boolean => (!a || !b ? !a && !b : a.status === b.status && (a.progress ?? 0) === (b.progress ?? 0));
/** Why a save was held back (Checked.held): what the other read found, if this page has heard and it isn't what it shows. */
export const overtaken = (other: Settled | undefined, shown: Listed): string => `${other && !sameEntry(other.now, shown) ? `Another check of your list found ${inWords(other.now)}` : 'Another tab changed or checked this show just now'}, so nothing was saved. Check list to see what it has now.`;
/**
 * Whether what `r` found for a show may be out of date already: another tab changed or checked the show while `r` was on
 * its way, so which of them saw the list last isn't known. Not if what the other found (`other`, if heard) is the same.
 */
export function inDoubt(r: Pick<Rechecked, 'list' | 'meanwhile'>, id: number, other?: Settled): boolean {
  const { changes, settled } = r.meanwhile, known = new Set(changes.map(c => c.id));
  // one made and settled meanwhile is only known by its id: it may be about this show
  const ids = new Set([...changes.filter(c => c.media === id && setsEntry(c)).map(c => c.id), ...[...settled].filter(x => !known.has(x))]);
  if (other && sameEntry(r.list?.get(id), other.now)) ids.delete(other.change.id);
  return ids.size > 0;
}
/** What to say when another read is heard of while a page already can't say what the list has: Check list still can. */
export const alsoFound = (s: Settled): string => `Another check of your list found ${inWords(s.now)}. Check list to see what it has now.`;
const instead = (id: number, s: Settled) => ({ said: foundOut(s), entry: s.now ? { mediaId: id, updatedAt: null, status: s.now.status ?? null, progress: s.now.progress ?? 0 } : null, settled: s });
// Check list for one show a page shows: one fresh read, as the account that clicked, that sends nothing (checkList()).
// entry: what your list has now (null: it isn't on it), or undefined if that couldn't be learned, and then the change
// stays unconfirmed. settled: what became of the change, if this read settled it.
// heard: what another read (the automatic check, another tab) found out about the change while this one was on its way.
// It stands in for an answer that never came. If another tab changed or checked the show meanwhile and the two don't
// agree, or what it found isn't known here (yet), nothing is taken for what the list has now: again is set, and the page
// offers Check list once more. That one is asked after the other was over, so it can tell.
export async function checkEntry(id: number, heard: () => Settled | undefined = () => undefined): Promise<{ said: string; entry?: Entry | null; settled?: Settled; again?: true }> {
  const r = await checkList([id]);
  if (r.accountChanged) return { said: NOT_CHECKED };
  const late = heard(), other = late && r.settled.some(s => s.change.id === late.change.id) ? undefined : late; // this read's own
  if (!r.list) return other ? instead(id, other) : { said: "Still couldn't check your list, so it may or may not be saved. Check again in a moment." };
  const entry = r.list.get(id) ?? null, settled = r.settled.filter(s => setsEntry(s.change)).at(-1);
  const readable = !entry || (isListStatus(entry.status) && Number.isInteger(entry.progress));
  if (other && !readable) return instead(id, other);
  if (readable && inDoubt(r, id, other)) {
    return { said: other && !sameEntry(entry, other.now) ? `Two checks of your list just now disagree: ${inWords(entry)}, or ${inWords(other.now)}. Check list again to see which it is.`
      : "Another tab changed or checked this show during that check, so it can't say what your list has now. Check list again.", again: true };
  }
  if (other && sameEntry(entry, other.now)) return { said: foundOut(other), entry, settled: other };
  return {
    said: settled ? foundOut(settled) : readable ? `Checked: ${entry ? `AniList has ${has({ progress: 0 }, entry, String)}` : "it isn't on your list"}.` : "Checked, but AniList didn't say what it is on your list. Check again in a moment.",
    ...(readable ? { entry } : {}), ...(settled ? { settled } : {}),
  };
}

// What a + Planning did to each show it asked about:
//   saved: AniList confirmed it is in Planning now;
//   unchanged: it was already in Planning, so nothing was sent for it;
//   conflict: it is on your list with another status (or changed since the page showed it), so it was left alone;
//   unavailable: nothing was sent: the list couldn't be checked, AniList was busy, the account changed, nobody who can
//     write is signed in, or the page no longer wanted the answer;
//   held: nothing was sent: another tab changed or checked your list during the check, so only Check list can tell;
//   unconfirmed: it was sent and AniList never confirmed it (its answer was lost, or it failed that show): it may or
//     may not be in Planning. Only Check list (checkList()) finds out; nothing resends it.
//   refused: it was sent and AniList answered that it didn't add it (r.error says why). Nothing was saved.
export type PlanOutcome = 'saved' | 'unchanged' | 'conflict' | 'unavailable' | 'held' | 'unconfirmed' | 'refused';
export function planOutcomes(r: Checked, ids: number[]): Map<number, PlanOutcome> {
  const lost = new Set(r.unconfirmed), refused = new Set(r.refused), held = new Set(r.held);
  return new Map(ids.map((id): [number, PlanOutcome] => {
    if (r.saved.has(id)) return [id, 'saved'];
    if (lost.has(id)) return [id, 'unconfirmed'];
    if (held.has(id)) return [id, 'held'];
    if (refused.has(id)) return [id, 'refused'];
    if (r.changed.has(id)) return [id, r.changed.get(id)?.status === 'PLANNING' ? 'unchanged' : 'conflict'];
    return [id, 'unavailable'];
  }));
}

const was = (n: number) => (n === 1 ? 'was' : 'were');
// What happened, in a sentence: "Added 3 to Planning; 2 were already on your list."
export function planReport(r: Checked, asked: number): string {
  if (r.accountChanged) return ACCOUNT_CHANGED;
  if (r.rateLimited) return 'AniList is busy right now, so nothing was added. Try again in a moment.';
  if (r.readOnly) return 'Log in with AniList on My pass to add shows to your list.';
  const n = { saved: 0, unchanged: 0, conflict: 0, unavailable: 0, held: 0, unconfirmed: 0, refused: 0 };
  // every show the save was asked about, in whichever result it landed
  const ids = [...new Set([...r.saved.keys(), ...r.changed.keys(), ...r.unknown, ...r.held, ...r.unconfirmed, ...r.refused])];
  for (const o of planOutcomes(r, ids).values()) n[o]++;
  if (!ids.length) return 'Nothing was added.';
  if (n.held === ids.length) return 'Another tab changed or checked your list just now, so nothing was added. Check list to see what it has now.';
  const listed = n.unchanged + n.conflict;
  if (!n.saved && !listed && !n.unconfirmed && !n.held && n.unavailable) return "Couldn't check your list, so nothing was added. Try again in a moment.";
  if (!n.saved && !n.unavailable && !n.unconfirmed && !n.held && listed) {
    const where = n.conflict ? 'on your list' : 'in Planning';
    return listed === 1 && asked === 1 ? `It's already ${where}, so nothing was changed.` : `${listed !== asked ? listed : listed === 2 ? 'Both' : `All ${listed}`} ${was(listed)} already ${where}, so nothing was added.`;
  }
  if (n.unconfirmed && n.unconfirmed === ids.length) return `AniList didn't answer, so ${n.unconfirmed === 1 ? 'it' : `the ${n.unconfirmed}`} may or may not have been added. ${CHECK}`;
  if (n.refused && n.refused === ids.length) return `AniList didn't add ${n.refused === 1 ? 'it' : `the ${n.refused}`}: ${why(r)}.`;
  const parts: string[] = [];
  if (n.saved) parts.push(n.saved === 1 && asked === 1 ? 'Added to Planning' : `Added ${n.saved} to Planning`);
  if (n.unchanged) parts.push(`${n.unchanged} ${was(n.unchanged)} already in Planning`);
  if (n.conflict) parts.push(`${n.conflict} ${was(n.conflict)} already on your list`);
  if (n.unavailable) parts.push(`${n.unavailable} couldn't be checked, so ${n.unavailable === 1 ? 'it was' : 'they were'} not added; try again`);
  if (n.held) parts.push(`${n.held} ${was(n.held)} not added, as another tab changed or checked your list just now`);
  if (n.unconfirmed) parts.push(`${n.unconfirmed} may or may not have been added (AniList didn't confirm ${n.unconfirmed === 1 ? 'it' : 'them'})`);
  if (n.refused) parts.push(`AniList didn't add ${n.refused} (${why(r)})`);
  return parts.join('; ') + '.' + (n.unconfirmed ? ` ${CHECK}` : n.held ? ' Check list to see.' : '');
}

// A page that offers + Planning from your list (Line): `list` is your entries as it knows them, `uncertain` the shows
// a save may or may not have added. An uncertain show offers Check list, never + Planning, until a check settles it.
const NOT_CHECKED = "You signed in as a different AniList account since that click, so your list wasn't checked.";
export interface PlanView { list: Map<number, Entry | SavedEntry>; uncertain: Set<number> }
// What a + Planning's result tells the page: saved and found entries go on the list, unconfirmed and held shows become uncertain.
export function afterPlan(view: PlanView, r: Checked): void {
  r.saved.forEach((e, id) => { view.list.set(id, e); view.uncertain.delete(id); });
  r.changed.forEach((e, id) => { if (e) view.list.set(id, e); else view.list.delete(id); view.uncertain.delete(id); });
  for (const id of [...r.unconfirmed, ...r.held]) { view.list.delete(id); view.uncertain.add(id); }
}
// What a Check list of `ids` tells the page, and the sentence that says so. A check that couldn't read the list, or
// read it as someone else, settles nothing: the shows stay uncertain. One whose entry came back with a status we
// can't read is on your list, but as what is unknown, so it stays uncertain too.
export function afterCheck(view: PlanView, ids: number[], r: Pick<Rechecked, 'list' | 'accountChanged'>): string {
  const one = ids.length === 1;
  if (r.accountChanged) return NOT_CHECKED;
  if (!r.list) return `Still couldn't check your list, so ${one ? 'it' : 'they'} may or may not have been added. Check again in a moment.`;
  let added = 0, other = 0, absent = 0, odd = 0;
  for (const id of ids) {
    const e = r.list.get(id);
    if (e && !isListStatus(e.status)) { odd++; continue; }
    view.uncertain.delete(id);
    if (!e) { view.list.delete(id); absent++; continue; }
    view.list.set(id, e);
    if (e.status === 'PLANNING') added++; else other++;
  }
  if (one) {
    if (added) return 'Checked: it was added to Planning.';
    if (other) return "Checked: it's on your list, so nothing more was changed.";
    if (absent) return "Checked: it wasn't added, so you can add it now.";
    return "Checked, but AniList didn't say what it is on your list. Check again in a moment.";
  }
  const parts = [
    added && `${added} ${was(added)} added to Planning`,
    other && `${other} ${other === 1 ? 'is' : 'are'} on your list`,
    absent && `${absent} ${absent === 1 ? "wasn't" : "weren't"} added, so you can add ${absent === 1 ? 'it' : 'them'} now`,
    odd && `${odd} couldn't be read; check again in a moment`,
  ].filter(Boolean);
  return `Checked: ${parts.join('; ')}.`;
}

// Everything gacha knows about your list, one record per show, so every card of a show shows the same thing.
// What a card shows is only a hint: + Planning looks the show up again, fresh and checked against the signed-in
// account, and saves only if it's confirmed absent. Each lookup takes a per-show generation, and an answer that
// a newer lookup or a save has overtaken is dropped. An answer that comes back after the token changed counts
// as unknown.
//   rider(): the signed-in rider ({ id, canWrite }); token(): the current token; lookup: listedStatus; save: saveChecked's
//   own unless a test passes a stand-in.
export type AddResult = 'added' | 'rate-limited' | 'account-changed' | 'unknown' | 'busy' | SlotState;
export interface PlanBoard {
  state(id: number): SlotState;
  slot(id: number, canWrite: boolean | undefined): string;
  learn(ids: number[]): Promise<void>;
  recheck(id: number): Promise<SlotState | 'stale'>;
  add(id: number): Promise<AddResult>;
}
interface BoardDeps { rider?: () => Promise<Who | null>; token?: () => string | null; identity?: () => Identity | undefined; lookup?: Lookup; save?: Save }
export function planBoard({ rider = me, token: tok = token, identity: ident = identity, lookup = listedStatus, save }: BoardDeps = {}): PlanBoard {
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
    // show's state now ('busy' if a save for it is already running). Rejects, with the sentence to show, when AniList
    // never confirmed the save: the show is then unknown, so its card offers Check list.
    async add(id) {
      if (busy.has(id)) return 'busy';
      busy.add(id);
      try {
        const g = next(id);
        const r = await saveChecked([{ id, seen: undefined, change: { status: 'PLANNING' } }],
          { identity: ident, lookup, ...(save ? { save } : {}), current: () => gens.get(id) === g }); // save: a test's stand-in, else saveChecked's own
        if (r.stale || r.readOnly) return state(id);
        if (r.changed.has(id)) { info.set(id, { entry: r.changed.get(id), known: true }); return state(id); } // never overwrite it
        if (r.accountChanged) { record(id, null, false); return 'account-changed'; }
        if (r.unknown.length || r.held.length) { record(id, null, false); return 'unknown'; } // couldn't check, or another tab did meanwhile
        next(id); // a save was attempted: anything asked before it is out of date now
        // refused: nothing was done, so + Planning again; the next click runs the whole check again
        if (r.rateLimited) { info.set(id, { known: true }); return 'rate-limited'; }
        if (r.refused.length) { info.set(id, { known: true }); throw new Error(planReport(r, 1)); } // and it says why
        // sent, never confirmed: it may or may not have saved. Only Check list now, never another + Planning by itself
        if (r.unconfirmed.length || r.error) { record(id, null, false); throw new Error(planReport(r, 1)); }
        info.set(id, { entry: r.saved.get(id), known: true });
        return 'added';
      } finally { busy.delete(id); }
    },
  };
}
