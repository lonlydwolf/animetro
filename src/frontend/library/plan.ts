// What a page shows about your list and its saves: the status tag or "+ Planning" on a card, the sentences that
// say what a save did, and the gacha's per-show board. The checked save itself is backend/library.
import type { MediaList } from '../../backend/integrations/anilist/types.js';
import { me, token, identity, type Identity } from '../../backend/account/index.js';
import { esc } from '../shell/escape.js';
import { STATUS } from '../shell/labels.js';
import { listedStatus, slotState, isListStatus, saveChecked, type Checked, type Entry, type Lookup, type LookupOptions, type Save, type SlotState, type Who } from '../../backend/library/index.js';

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
    // show's state now ('busy' if a save for it is already running)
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
