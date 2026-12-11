// "My metro map": every franchise you've touched as a line, every season/movie/OVA a station.
// Grouping, layout geometry and the SVG for one line. No DOM or network, so test/check.mjs can run it.
import { relations, type FuzzyDate, type Media, type MediaList, type MediaListStatus, type MediaRelation } from './anilist.js';
import { title } from './api.js';
import { esc } from './ui.js';
import { service, type Level, type Stop } from './backend/watch-order/index.js';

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
  // set by carriage.ts overlay(): who rode it, and your friend's list status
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
export const PALETTE: readonly string[] = ['#f39700', '#e60012', '#00a7db', '#00a650', '#9b7cb6', '#00ada9', '#d7c447', '#bb641d', '#e85298', '#9caeb7', '#6cbb5a', '#3a7bd5'];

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

// Express/Rapid/Local for each station, the same rule as the line page (backend/watch-order service()): main story is the
// prequel/sequel chain through the line's most popular series, everything else is judged by how many of its fans watched it.
const SERIES = new Set<string | null | undefined>(['TV', 'TV_SHORT', 'ONA']), MAIN = new Set([...SERIES, 'MOVIE']);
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
  for (const s of stations) {
    s.role = chain.has(s.id) && (MAIN.has(s.format) || !s.format) ? 'main' : 'side';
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

// Snake layout: stations left to right, U-turn, right to left... within `width`.
// Returns station points and an SVG path that runs through them with rounded U-turns.
export interface Point { x: number; y: number; row: number }
export function snake(n: number, width: number, { gap = 64, pad = 44, row = 128, top = 92 }: { gap?: number; pad?: number; row?: number; top?: number } = {}): { pts: Point[]; d: string; height: number; per: number } {
  const per = Math.max(2, Math.floor((width - pad * 2) / gap) + 1);
  const pts = Array.from({ length: n }, (_, i) => {
    const r = Math.floor(i / per), k = i % per, x = pad + (r % 2 ? per - 1 - k : k) * gap;
    return { x, y: top + r * row, row: r };
  });
  const first = pts[0];
  let d = first ? `M${first.x} ${first.y}` : '';
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!;
    if (a.row === b.row) d += ` L${b.x} ${b.y}`;
    else { const bulge = a.row % 2 ? -row * .42 : row * .42; d += ` C${a.x + bulge} ${a.y} ${b.x + bulge} ${b.y} ${b.x} ${b.y}`; }
  }
  const rows = (pts.at(-1)?.row ?? -1) + 1;
  return { pts, d, height: top + (rows - 1) * row + 46, per };
}

export const STATE: Readonly<Record<StationState, string>> = {
  done: 'Ridden', here: 'You are here', paused: 'Paused', dropped: 'Dropped',
  planned: 'On your Planning list', unridden: 'Not ridden yet', soon: 'Under construction',
};

// Optional, for drawing a line with more on it (Shared carriage): mark(station, x, y, color, pulse) draws a station's
// marker, tip(station) says what its state is in the tooltip, head is HTML added to the line's heading.
export type Mark = (s: Station, x: number, y: number, color: string | undefined, pulse: boolean) => string;
export interface LineLook { mark?: Mark; tip?: (s: Station) => string; head?: string }
export function lineSvg(l: Line, width: number, svc: Level = 'rapid', { mark = (s, x, y, c, pulse) => marker(s.state, x, y, c, pulse), tip = s => STATE[s.state], head = '' }: LineLook = {}): string {
  const { pts, d, height } = snake(l.total, width);
  const letter = (title(l.anchor).match(/[A-Za-z]/)?.[0] || 'A').toUpperCase();
  const here = l.stations.findIndex(s => s.state === 'here');
  return `
    <article class="mline" style="--c:${l.color}">
      <a class="mline-head" href="line.html?id=${l.anchor.id}&stops=${svc}">
        <span class="roundel" aria-hidden="true">${letter}</span>
        <b>${esc(title(l.anchor))}</b>
        <span class="hint" style="margin:0">${l.done} of ${l.total} ridden${l.complete ? ' · end to end' : ''}</span>${head}
      </a>
      <svg class="mline-map" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(title(l.anchor))}: ${l.done} of ${l.total} stations ridden">
        <path d="${d}" class="track" />
        <path d="${d}" class="track-color" stroke="${l.color}" />
        ${pts.map((p, i) => {
          const s = l.stations[i]!, name = title(s); // one point per station
          return `<a href="anime.html?id=${s.id}">
            <title>${esc(name)} (${s.format ? s.format.replace('_', ' ') : ''}${s.startDate?.year ? `, ${s.startDate.year}` : ''}): ${esc(tip(s))}</title>
            ${mark(s, p.x, p.y, l.color, i === here)}
            <text x="${p.x + 6}" y="${p.y - 16}" transform="rotate(-32 ${p.x + 6} ${p.y - 16})" class="st-name${s.state === 'unridden' || s.state === 'soon' ? ' dim' : ''}">${esc(name.length > 20 ? name.slice(0, 19) + '…' : name)}</text>
            <text x="${p.x}" y="${p.y + 27}" class="st-code">${letter}${String(i + 1).padStart(2, '0')}</text>
          </a>`;
        }).join('')}
      </svg>
    </article>`;
}

// Station markers: Tokyo-Metro style rings, filled in as you ride.
export function marker(state: StationState | undefined, x: number, y: number, color: string | undefined, pulse = false): string {
  const r = 9;
  switch (state) {
    case 'done': return `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="${color}" stroke-width="5"/>`;
    case 'here': return `${pulse ? `<circle cx="${x}" cy="${y}" r="${r + 6}" class="pulse" fill="${color}"/>` : ''}<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="${color}" stroke-width="5"/><circle cx="${x}" cy="${y}" r="3.5" fill="${color}"/>`;
    case 'paused': return `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="${color}" stroke-width="5"/><rect x="${x - 3}" y="${y - 3.5}" width="2" height="7" fill="${color}"/><rect x="${x + 1}" y="${y - 3.5}" width="2" height="7" fill="${color}"/>`;
    case 'dropped': return `<circle cx="${x}" cy="${y}" r="${r}" style="fill:var(--rail);stroke:var(--dim)" stroke-width="3"/><path d="M${x - 4} ${y - 4} L${x + 4} ${y + 4} M${x + 4} ${y - 4} L${x - 4} ${y + 4}" style="stroke:var(--dim)" stroke-width="2.4"/>`;
    case 'planned': return `<circle cx="${x}" cy="${y}" r="${r}" style="fill:var(--night)" stroke="${color}" stroke-width="3" stroke-dasharray="4 3"/>`;
    case 'soon': return `<circle cx="${x}" cy="${y}" r="${r}" style="fill:var(--night);stroke:var(--dim)" stroke-width="2.5" stroke-dasharray="2 3"/>`;
    default: return `<circle cx="${x}" cy="${y}" r="${r}" style="fill:var(--night);stroke:color-mix(in srgb, var(--rail) 50%, var(--dim))" stroke-width="3.5"/>`;
  }
}
