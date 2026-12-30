// Watch-order logic, no DOM and no network: crawl() is handed a fetchMany(ids) function.
import { relations } from '../integrations/anilist/media.js';
import type { Media, MediaRelation } from '../integrations/anilist/types.js';

// A stop on a line: an AniList entry with what classify() made of it.
export type Role = 'main' | 'side' | 'recap' | 'Alternate version' | 'Spin-off';
// versionOf: for a main-story film, the series on the main line it is a later film version of (see versionOf())
export interface Stop extends Media { role?: Role; versionOf?: number }
export interface Graph { media: Map<number, Stop | null>; want: Map<number, boolean>; expanded: Set<number> }
export type Level = 'express' | 'rapid' | 'local';
// Relations we walk through to find the whole franchise...
const FOLLOW = new Set<MediaRelation>(['PREQUEL', 'SEQUEL', 'PARENT', 'SIDE_STORY', 'SUMMARY', 'COMPILATION']);
// ...and ones we show as "transfers" but don't walk (walking them pulls in whole other franchises).
const LEAF = new Set<MediaRelation>(['SPIN_OFF', 'ALTERNATIVE']);
export const MAX_STOPS = 120;
const BATCH = 50; // ids per fetchMany call
const SERIES = new Set<string>(['TV', 'TV_SHORT', 'ONA']);
const MAIN_FORMATS = new Set<string>([...SERIES, 'MOVIE']);

export const ROLE: Partial<Record<Role, string>> = {
  main: 'Main story',
  side: 'Side story',
  recap: 'Recap, safe to skip',
};

// Release order: an unknown part of a date counts as late (a year not set yet sorts last)
const dateKey = (m: Pick<Media, 'startDate'>): number => {
  const s = m.startDate || {};
  return (s.year ?? 9999) * 10000 + (s.month ?? 12) * 100 + (s.day ?? 31);
};
export const byDate = (a: Pick<Media, 'id' | 'startDate'>, b: Pick<Media, 'id' | 'startDate'>): number => dateKey(a) - dateKey(b) || a.id - b.id;

// ---- crawl ---------------------------------------------------------------
// Walks from the root through the shows `at` has (null: AniList didn't return it, undefined: not asked yet), a batch at a
// time as they'd be fetched one step after another, so the order they are found in stays the same however they came.
// want: id -> should we walk its relations? expanded: the shows that were walked.
function walk<M extends Pick<Media, 'relations'>>(rootId: number, at: (id: number) => M | null | undefined) {
  const media = new Map<number, M | null>(), want = new Map([[rootId, true]]), expanded = new Set<number>();
  for (;;) {
    const batch = [...want.keys()].filter(id => !media.has(id) && at(id) !== undefined).slice(0, BATCH);
    if (!batch.length) return { media, want, expanded };
    for (const id of batch) media.set(id, at(id) ?? null);
    for (let changed = true; changed;) {
      changed = false;
      for (const [id, follow] of [...want]) {
        const m = media.get(id);
        if (!follow || !m || expanded.has(id)) continue;
        expanded.add(id);
        changed = true;
        for (const e of relations(m)) {
          if (e.node.type !== 'ANIME') continue;
          if (FOLLOW.has(e.relationType)) want.set(e.node.id, true);
          else if (LEAF.has(e.relationType) && !want.has(e.node.id)) want.set(e.node.id, false);
        }
      }
    }
  }
}
// Every answer also has its shows' neighbours with relations of their own (line.ts asks for both), so each round asks for
// the shows two steps on, and a long series takes about half the rounds. Those neighbours only say what to ask for next:
// the line itself is what is reached through the shows AniList returned, so one it leaves out ends its branch as ever.
export async function crawl(rootId: number, fetchMany: (ids: number[]) => Promise<Stop[]>, onProgress: (found: number) => void = () => {}): Promise<Graph & { capped: boolean }> {
  const asked = new Map<number, Stop | null>(); // id -> media (null if AniList didn't return it)
  const ahead = new Map<number, Media>(); // neighbours of those, with their relations
  for (;;) {
    const { want } = walk<Pick<Media, 'relations'>>(rootId, id => (asked.has(id) ? asked.get(id) : ahead.get(id)));
    // never fetch past the cap: each batch is limited to the room that's left
    const todo = [...want.keys()].filter(id => !asked.has(id)).slice(0, Math.min(BATCH, MAX_STOPS - asked.size));
    if (!todo.length) break;
    const found = await fetchMany(todo);
    todo.forEach(id => asked.set(id, null));
    for (const m of found) {
      asked.set(m.id, m);
      for (const { node } of relations(m)) if (node.relations) ahead.set(node.id, node);
    }
    onProgress([...asked.values()].filter(Boolean).length);
  }
  const line = walk(rootId, id => asked.get(id)); // leaves out any asked for too soon: only a show AniList left out leads there
  return { ...line, capped: line.media.size < line.want.size };
}

// ---- figure out what each stop is ---------------------------------------
export function classify(rootId: number, { media, want, expanded }: Graph, { adult = false }: { adult?: boolean } = {}): { stops: Stop[]; transfers: Stop[]; anchor: Stop } {
  const all = [...media.values()].filter((m): m is Stop => !!m && (adult || !m.isAdult) && m.format !== 'MUSIC');
  if (!all.length) throw new Error('That series could not be found on AniList.');
  const byId = new Map(all.map(m => [m.id, m]));
  const inbound = new Map(all.map(m => [m.id, new Set<MediaRelation>()]));
  // stops that are another version of each stop, as either one lists it (a stop's own edges, and walked stops' edges to it)
  const versions = new Map(all.map(m => [m.id, new Set(relations(m).filter(e => e.relationType === 'ALTERNATIVE').map(e => e.node.id))]));
  for (const id of expanded) {
    for (const e of relations(media.get(id))) {
      inbound.get(e.node.id)?.add(e.relationType);
      if (e.relationType === 'ALTERNATIVE') versions.get(e.node.id)?.add(id);
    }
  }
  const followed = all.filter(m => want.get(m.id));
  // a popularity AniList sends as null counts as 0, one it doesn't send never wins (as when this was plain JS)
  const popularity = (m: Stop) => (m.popularity === null ? 0 : m.popularity ?? NaN);
  const pop = (arr: Stop[]) => arr.reduce<Stop | null>((a, b) => (popularity(b) > (a?.popularity ?? -1) ? b : a), null);
  // all is not empty, so the last fallback always finds something
  const anchor = pop(followed.filter(m => ['TV', 'TV_SHORT', 'ONA'].includes(m.format ?? ''))) || pop(followed) || byId.get(rootId) || all[0]!;

  // Main line = everything connected to the anchor through prequel/sequel links.
  const chain = new Set([anchor.id]);
  for (const queue = [anchor]; queue.length;) {
    const m = queue.pop()!;
    for (const e of relations(m)) {
      const n = byId.get(e.node.id);
      if (n && (e.relationType === 'SEQUEL' || e.relationType === 'PREQUEL') && !chain.has(n.id)) { chain.add(n.id); queue.push(n); }
    }
  }
  const stops: Stop[] = [], transfers: Stop[] = [];
  for (const m of all) {
    const rel = inbound.get(m.id)!;
    if (chain.has(m.id)) m.role = chainRole(m, rel, anchor);
    else if (rel.has('SUMMARY') || rel.has('COMPILATION')) m.role = 'recap';
    else if (want.get(m.id)) m.role = 'side';
    else m.role = rel.has('ALTERNATIVE') ? 'Alternate version' : 'Spin-off';
    (ROLE[m.role] ? stops : transfers).push(m);
  }
  // once every stop has its role: which series a main-story film is a version of
  for (const m of stops) m.versionOf = versionOf(m, [...versions.get(m.id)!].flatMap(id => byId.get(id) ?? []));
  return { stops, transfers, anchor };
}

/**
 * What a stop on the prequel/sequel chain is, from the relation types other stops link to it with (`into`) and the
 * line's main show. Shared by classify() and My map, so a stop rides the same service on both.
 */
export function chainRole(m: Stop, into: ReadonlySet<MediaRelation>, anchor: Pick<Media, 'popularity'> | null | undefined): 'main' | 'recap' | 'side' {
  const recap = into.has('SUMMARY') || into.has('COMPILATION');
  // a format AniList hasn't filled in yet (upcoming sequels) still counts as main story
  if (!m.format) return 'main';
  // AniList chains theatrical summaries of a series as sequels too; one it also lists as a summary or compilation is
  // a recap, however many lists it is on (in 41 franchises, 10 of 10 such films were). A TV season stays a season.
  if (MAIN_FORMATS.has(m.format)) return recap && m.format !== 'TV' && m.format !== 'TV_SHORT' ? 'recap' : 'main';
  if (recap) return 'recap';
  // AniList files some endings as TV specials (an hour or more each). One on the chain that is on enough lists to ride
  // the Rapid as an extra is the story itself. A short or chibi one stays an extra, and so does one not out yet or
  // without a count, which nothing can judge. Both the line page and My map ask for tags; should an answer leave them
  // out, a chibi short can't be ruled out, so it stays an extra too and rides by its count
  const lists = reachOf(m, anchor);
  const story = m.format === 'SPECIAL' && m.status !== 'NOT_YET_RELEASED' && lists !== null && lists >= REACH && Array.isArray(m.tags) && !short(m);
  return story ? 'main' : 'side';
}

/**
 * The series on the main line that a main-story film is another version of and came out after, if any: a film version
 * of it (a theatrical retelling), not more story, though AniList may chain it as a sequel. `others` are the stops
 * AniList lists as another version of it, either way, with their roles set. A film that came first, with a series
 * made from it later, is the other way round and stays; so does a version of a series off the main line (an older
 * adaptation), and a film not out yet, whose date may still move.
 */
export function versionOf(m: Stop, others: Iterable<Stop>): number | undefined {
  if (m.role !== 'main' || m.format !== 'MOVIE' || m.status === 'NOT_YET_RELEASED' || !m.startDate?.year) return undefined;
  for (const o of others) if (o.role === 'main' && SERIES.has(o.format ?? '') && o.startDate?.year && dateKey(m) > dateKey(o)) return o.id;
  return undefined;
}

// ---- train services: which stops most people skip ---------------------------
// Express = the main story. Rapid = the main story plus the extras most fans watch. Local = every stop.
// AniList has no "canon" flag, so we read the crowd: popularity is how many users have an entry on their
// list. An extra on only a few % as many lists as the main show is usually skippable. That compares two totals:
// AniList doesn't say who has both on their list, so the wording never claims it.
// A side stop on 15% as many lists as the main show still rides the Rapid. Tried on 41 franchises: the extras most
// fans watch (a standalone series film, a liked prequel OVA) sat at 13-21% and the skippable ones below 12%, so a
// quarter left most of the first on the Local. The same cut ends the fresh rule below (a new extra under it rides the
// Rapid anyway, one already past it rides by its count) and makes a TV special on the chain main story (chainRole()).
const REACH = .15;
// months: newer entries haven't collected list adds yet, so popularity can't judge them. Kept short because real
// story movies get added fast (Chainsaw Man's Reze movie: 250k lists within a year; the JJK compilation: 2%)
const FRESH = 6;
export interface Service { level: Level; why?: string }
// A count AniList left out or sent as null is unknown, not zero: only a number is a measurement (0 included).
const count = (n: number | null | undefined): number | null => (typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null);
// How many lists a stop is on next to the main show. null when either count is unknown or the main show has none to
// compare with: no evidence either way. Not capped: an extra can be on more lists than the main show (150%, not 100%)
function reachOf(m: Pick<Media, 'popularity'>, anchor: Pick<Media, 'popularity'> | null | undefined): number | null {
  const own = count(m.popularity), base = count(anchor?.popularity);
  return own !== null && base ? own / base : null;
}
// a chibi comedy short or an extra of 15 minutes or less: what it is decides, not how many lists it is on
const chibi = (m: Stop): boolean => !!m.tags?.some(t => t.name === 'Chibi');
const short = (m: Stop): boolean => chibi(m) || (!!m.duration && m.duration <= 15 && m.format !== 'TV');
export function service(m: Stop, anchor: Pick<Media, 'popularity'> | null | undefined, now: Date = new Date()): Service {
  const reach = reachOf(m, anchor);
  // short, as a stop's tag doesn't wrap on a phone
  const share = reach === null ? '' : `lists vs main show: ${reach < .01 ? '<1%' : `${Math.round(reach * 100)}%`}`;
  const s = m.startDate || {};
  const fresh = !!s.year && (now.getFullYear() * 12 + now.getMonth()) - (s.year * 12 + (s.month || 1) - 1) < FRESH;
  if (m.role === 'main') {
    if (m.versionOf) return { level: 'local', why: 'film version of a series on this line' };
    // theatrical compilations of TV seasons are often linked as sequels; real story movies get added to lists,
    // compilations mostly don't (JJK 0: 45% as many lists as the series, the JJK recap films: 2-3%). A count can't
    // tell which it is (the second half of a two-part finale collects fewer too), so the reason says only what was
    // measured, and it needs a measured count: without one the movie stays on the main story
    if (reach !== null && m.format !== 'TV' && m.format !== 'TV_SHORT' && m.format && m.status !== 'NOT_YET_RELEASED' && !fresh && reach < .1)
      return { level: 'local', why: `few ${share}` };
    return { level: 'express' };
  }
  if (m.role === 'recap') return { level: 'local', why: 'recap of earlier episodes' };
  // not out yet: hardly anyone has it on their list, so popularity says nothing
  if (m.status === 'NOT_YET_RELEASED') return { level: 'rapid', why: 'not out yet' };
  if (fresh && (reach === null || reach < REACH)) return { level: 'rapid', why: 'new, too early to judge' };
  if (chibi(m)) return { level: 'local', why: 'chibi comedy short' };
  if (short(m)) return { level: 'local', why: `${m.duration}-minute extra` };
  // an extra rides the Rapid only on a count that shows it; with none it stays on the Local, as before, but says why
  if (reach === null) return { level: 'local', why: 'list count unknown' };
  return { level: reach >= REACH ? 'rapid' : 'local', why: share };
}

// ---- Junction Box: where spin-offs and other versions branch off the line ---------------------------------
// Each transfer hangs off the stop it's related to (from either side's relations). If that stop isn't shown
// (Express hides it, say), it moves back to the nearest shown stop before it in `order` (the release or story
// order on screen, before filtering); with no link at all, it goes by release date.
// Returns Map(shown stop id -> [{ media, kind: 'alt' | 'spin', earlier }]).
export interface Junction { media: Stop; kind: 'alt' | 'spin'; earlier: boolean }
export function junctions(shown: Stop[], order: Stop[], transfers: Stop[]): Map<number, Junction[]> {
  const out = new Map<number, Junction[]>();
  if (!shown.length) return out;
  const visible = new Set(shown);
  const linked = (a: Stop, b: Stop): MediaRelation[] => relations(a).filter(e => e.node.id === b.id).map(e => e.relationType);
  const byRelease = [...shown].sort(byDate);
  const back = (s: Stop): Stop => order.slice(0, order.indexOf(s) + 1).reverse().find(x => visible.has(x)) || shown[0]!;
  for (const t of [...transfers].sort(byDate)) {
    const from = order.filter(s => linked(s, t).length || linked(t, s).length).sort(byDate)[0];
    const types = from ? [...linked(from, t), ...linked(t, from)] : [];
    const at = from ? back(from) : [...byRelease].reverse().find(s => dateKey(s) <= dateKey(t)) || byRelease[0]!;
    const kind: Junction['kind'] = types.includes('ALTERNATIVE') || t.role === 'Alternate version' ? 'alt' : 'spin';
    out.set(at.id, [...(out.get(at.id) || []), { media: t, kind, earlier: from ? dateKey(t) < dateKey(from) : false }]);
  }
  return out;
}

// Story order: respect prequel/sequel/side-story links, break ties by release date.
export function storyOrder<S extends Stop>(stops: S[]): S[] {
  const ids = new Set(stops.map(m => m.id));
  const next = new Map(stops.map(m => [m.id, new Set<number>()]));
  const indeg = new Map(stops.map(m => [m.id, 0]));
  // a and b are both stops (ids has them), so both maps have entries for them
  const edge = (a: number, b: number) => { const out = next.get(a)!; if (a !== b && !out.has(b)) { out.add(b); indeg.set(b, indeg.get(b)! + 1); } };
  for (const m of stops) {
    for (const e of relations(m)) {
      if (!ids.has(e.node.id)) continue;
      if (['SEQUEL', 'SIDE_STORY', 'SUMMARY', 'COMPILATION'].includes(e.relationType)) edge(m.id, e.node.id);
      if (['PREQUEL', 'PARENT'].includes(e.relationType)) edge(e.node.id, m.id);
    }
  }
  const left = [...stops].sort(byDate), out: S[] = [];
  while (left.length) {
    // ponytail: O(n²) pick, n <= 120 stops so it's instant
    let i = left.findIndex(m => indeg.get(m.id) === 0);
    if (i < 0) i = 0; // cycle in AniList data: fall back to earliest release
    const m = left.splice(i, 1)[0]!;
    out.push(m);
    for (const n of next.get(m.id)!) indeg.set(n, indeg.get(n)! - 1);
  }
  return out;
}
