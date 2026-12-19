// "My metro map": every franchise you've touched as a line, every season/movie/OVA a station. How your list
// groups into lines, how each station looks, Map Rewind, train services and studio districts. Pure rules, with no
// DOM, network or start-up, so tests/backend/map/ runs them in plain Node. Drawing a line is frontend/map/draw.ts.
import { relations } from '../integrations/anilist/media.js';
import type { FuzzyDate, Media, MediaList, MediaListStatus, MediaRelation } from '../integrations/anilist/types.js';
// order.js itself, not the watch-order index: the index also loads its AniList requests (gql.ts), and these rules
// must load without them.
import { chainRole, service, versionOf, type Level, type Stop } from '../watch-order/order.js';

export type StationState = 'done' | 'here' | 'paused' | 'dropped' | 'soon' | 'planned' | 'unridden';
/** A stop on My map: the show, where it is on your list, and how the line draws it. */
export interface Station extends Stop {
  list: MediaListStatus | null | undefined;
  progress?: number | null;
  completedAt?: FuzzyDate | null;
  startedAt?: FuzzyDate | null;
  updatedAt?: number | null;
  state: StationState;
  svc?: Level;
  // set by overlay() (carriage.ts): who rode it, and your friend's list status
  who?: 'both' | 'me' | 'friend' | null;
  them?: MediaListStatus | null;
}
/** One franchise as a line. color is set by the page that draws it. */
export interface Line {
  id: number;
  anchor: Station;
  stations: Station[];
  done: number;
  total: number;
  complete: boolean;
  riding: boolean;
  studio: string | null;
  color?: string;
}
/** A list entry as My map reads it (its query asks for media.relations and media.studios). */
export type MapEntry = Pick<MediaList, 'status' | 'progress' | 'completedAt' | 'startedAt' | 'updatedAt'> & { media: Media };

// Links that make two entries the same franchise line. Summaries, spin-offs and alternate versions don't.
const LINK = new Set<MediaRelation>(['PREQUEL', 'SEQUEL', 'PARENT', 'SIDE_STORY']);
const TOUCHED = new Set<MediaListStatus | null | undefined>(['COMPLETED', 'REPEATING', 'CURRENT', 'PAUSED', 'DROPPED']);

const dateKey = (m: Pick<Media, 'startDate'>): number => { const s = m.startDate || {}; return (s.year ?? 9999) * 10000 + (s.month ?? 12) * 100 + (s.day ?? 31); };

// What a station looks like, from your list status (null = not on your list).
export function stationState(s: Pick<Station, 'list' | 'status'>): StationState {
  if (s.list === 'COMPLETED' || s.list === 'REPEATING') return 'done';
  if (s.list === 'CURRENT') return 'here';
  if (s.list === 'PAUSED') return 'paused';
  if (s.list === 'DROPPED') return 'dropped';
  if (s.status === 'NOT_YET_RELEASED') return 'soon';
  if (s.list === 'PLANNING') return 'planned';
  return 'unridden';
}

// entries: AniList list entries with media.relations. Each entry's direct franchise neighbours that aren't
// on your list come along as unridden stations, so a line shows the stop you haven't reached yet.
export function franchises(entries: MapEntry[], now: Date = new Date()): Line[] {
  // state is worked out per line below, once the stations are grouped
  const node = new Map<number, Station>();
  for (const e of entries) node.set(e.media.id, { ...e.media, list: e.status, progress: e.progress, completedAt: e.completedAt, startedAt: e.startedAt, updatedAt: e.updatedAt, state: 'unridden' });
  for (const e of entries) for (const ed of relations(e.media)) {
    const n = ed.node;
    if (n.type === 'ANIME' && n.format !== 'MUSIC' && LINK.has(ed.relationType) && !node.has(n.id)) node.set(n.id, { ...n, list: null, state: 'unridden' });
  }
  // union-find over the franchise links
  const parent = new Map([...node.keys()].map(id => [id, id]));
  // every id in node has a parent entry, and parents are ids in node
  const find = (id: number): number => { while (parent.get(id) !== id) { parent.set(id, parent.get(parent.get(id)!)!); id = parent.get(id)!; } return id; };
  for (const e of entries) for (const ed of relations(e.media)) {
    if (LINK.has(ed.relationType) && node.has(ed.node.id)) parent.set(find(e.media.id), find(ed.node.id));
  }
  const groups = new Map<number, Station[]>();
  for (const [id, station] of node) { const r = find(id); groups.set(r, [...(groups.get(r) || []), station]); }

  const lines: Line[] = [];
  for (const stations of groups.values()) {
    if (!stations.some(s => TOUCHED.has(s.list))) continue; // only franchises you've actually ridden
    stations.sort((a, b) => dateKey(a) - dateKey(b) || a.id - b.id);
    const onList = stations.filter(s => s.list);
    // a touched station is on your list, so onList isn't empty
    const anchor = onList.reduce((a, b) => ((b.popularity || 0) > (a.popularity || 0) ? b : a), onList[0]!);
    stations.forEach(s => (s.state = stationState(s)));
    grade(stations, now);
    lines.push({
      id: anchor.id, anchor, stations, ...tally(stations),
      // the animation studio, not a producer/publisher like Aniplex that AniList also marks as main
      studio: (anchor.studios?.nodes || []).find(n => n.isAnimationStudio)?.name || null,
    });
  }
  // biggest lines first, then name
  return lines.sort((a, b) => b.total - a.total || b.done - a.done || a.id - b.id);
}

function tally(stations: Station[]): Pick<Line, 'done' | 'total' | 'complete' | 'riding'> {
  const done = stations.filter(s => s.state === 'done').length;
  const out = stations.filter(s => s.state !== 'soon').length;
  return { done, total: stations.length, complete: done === out && out > 0, riding: stations.some(s => s.state === 'here') };
}

// Express/Rapid/Local for each station, the same rule as the line page (backend/watch-order chainRole(), versionOf() and
// service()): main story is the prequel/sequel chain through the line's most popular series, less what AniList lists
// as a summary or a later film version, everything else by how many lists it's on next to that series. The map asks for
// tags as the line page does, so a finale special on the chain rides the Express and a chibi extra the Local here too.
const SERIES = new Set<string | null | undefined>(['TV', 'TV_SHORT', 'ONA']);
function grade(stations: Station[], now: Date): void {
  const pop = (arr: Station[]) => arr.reduce<Station | null>((a, b) => ((b.popularity || 0) > (a?.popularity ?? -1) ? b : a), null);
  const anchor = pop(stations.filter(s => SERIES.has(s.format))) || pop(stations);
  if (!anchor) return; // a line always has stations
  const next = new Map(stations.map(s => [s.id, [] as number[]]));
  for (const s of stations) for (const e of relations(s)) {
    if ((e.relationType === 'SEQUEL' || e.relationType === 'PREQUEL') && next.has(e.node.id)) { next.get(s.id)!.push(e.node.id); next.get(e.node.id)!.push(s.id); }
  }
  const chain = new Set([anchor.id]);
  for (const q = [anchor.id]; q.length;) for (const id of next.get(q.pop()!)!) if (!chain.has(id)) { chain.add(id); q.push(id); }
  // what links to each station, and which stations are another version of it, as either one's relations say
  const byId = new Map(stations.map(s => [s.id, s]));
  const into = new Map(stations.map(s => [s.id, new Set<MediaRelation>()]));
  const versions = new Map(stations.map(s => [s.id, new Set<Station>()]));
  for (const s of stations) for (const e of relations(s)) {
    const n = byId.get(e.node.id);
    if (!n) continue;
    into.get(n.id)!.add(e.relationType);
    if (e.relationType === 'ALTERNATIVE') { versions.get(n.id)!.add(s); versions.get(s.id)!.add(n); }
  }
  for (const s of stations) s.role = chain.has(s.id) ? chainRole(s, into.get(s.id)!, anchor) : 'side';
  for (const s of stations) {
    s.versionOf = versionOf(s, versions.get(s.id)!);
    s.svc = service(s, anchor, now).level;
  }
}

// Map Rewind: the network as it stood at the end of `year`, from your list's start and finish dates.
// Finished then: ridden. Started but not finished then: you were on it. Not out yet: under construction.
// Lines you hadn't boarded yet disappear. Without a finish date, the start date stands in (you can't finish
// before you start, and most shows end soon after), then the time the entry was last changed (often much later:
// sync tools and re-scoring touch it); both count as approximate. Finished shows with no date at all wait in the
// siding (left out) until you're back at Now.
const fuzzy = (d: FuzzyDate | null | undefined): number | null => (d?.year ? d.year * 10000 + (d.month || 12) * 100 + (d.day || 31) : null);
const stamp = (ts: number | null | undefined): number | null => { if (!ts) return null; const d = new Date(ts * 1000); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
const BOARDED = new Set<StationState>(['done', 'here', 'paused', 'dropped']);
export function rewind<L extends Line>(lines: L[], year: number): { lines: L[]; siding: number; approx: number } {
  const end = year * 10000 + 1231;
  let siding = 0, approx = 0;
  const out: L[] = [];
  for (const l of lines) {
    const stations = l.stations.map((s): Station => {
      const finished = s.state === 'done' ? fuzzy(s.completedAt) ?? fuzzy(s.startedAt) ?? stamp(s.updatedAt) : null;
      const began = fuzzy(s.startedAt) ?? (s.state === 'done' ? finished : stamp(s.updatedAt));
      if (s.state === 'done' && !finished) siding++;
      else if (s.state === 'done' && !fuzzy(s.completedAt)) approx++;
      let state: StationState;
      if (s.status === 'NOT_YET_RELEASED' || (s.startDate?.year ?? -Infinity) > year) state = 'soon';
      else if (s.state === 'done') state = finished && finished <= end ? 'done' : began && began <= end ? 'here' : 'unridden';
      else if (BOARDED.has(s.state)) state = began && began <= end ? s.state : 'unridden';
      else state = 'unridden';
      return { ...s, state };
    });
    if (stations.some(s => BOARDED.has(s.state))) out.push({ ...l, stations, ...tally(stations) });
  }
  return { lines: out, siding, approx };
}

// The first year anything on your map was finished (for the slider's start), or null.
export function firstYear(lines: Line[]): number | null {
  // the earliest date on each stop: started or finished; when it was last changed only if neither is set
  const earliest = (s: Station): number => {
    const y = Math.min(s.startedAt?.year || Infinity, s.completedAt?.year || Infinity);
    if (Number.isFinite(y)) return y; // Math.min(Infinity, Infinity) is truthy, so test finiteness, not ||
    return s.updatedAt ? new Date(s.updatedAt * 1000).getFullYear() : Infinity;
  };
  const years = lines.flatMap(l => l.stations.map(earliest).filter(Number.isFinite));
  return years.length ? Math.min(...years) : null;
}

// One line as a train service sees it: express | rapid | local.
export function ride<L extends Line>(l: L, svc: Level): L {
  if (svc === 'local') return l;
  const stations = l.stations.filter(s => s.svc === 'express' || (svc === 'rapid' && s.svc === 'rapid'));
  return { ...l, stations, ...tally(stations) };
}

// Studios with 2+ lines become districts; everything else lands in "Other lines".
export interface District<L extends Line = Line> { name: string | null; lines: L[] }
export function districts<L extends Line>(lines: L[]): District<L>[] {
  const by = new Map<string, L[]>();
  for (const l of lines) { const k = l.studio || ''; by.set(k, [...(by.get(k) || []), l]); }
  const big = [...by].filter(([k, ls]) => k && ls.length > 1).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const rest = [...by].filter(([k, ls]) => !k || ls.length < 2).flatMap(([, ls]) => ls);
  return [...big.map(([name, ls]): District<L> => ({ name, lines: ls })), ...(rest.length ? [{ name: null, lines: rest }] : [])];
}
