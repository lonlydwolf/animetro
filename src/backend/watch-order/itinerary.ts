// A line as one rider rides it: the stops a view shows and in which order, the ones it leaves out and why, where other
// lines branch off, how far along the rider is, what is left and when they'd arrive, and which shows + Planning may
// offer. Pure logic, no DOM, no network and no clock of its own: the caller hands in the line, the rider's list as the
// page read it, the view and the time. The line page draws its stops, its totals, its share card and its Add all from
// one result, so they can't disagree. Wording, number formats and dates in words stay with the page.
import type { MediaList } from '../integrations/anilist/types.js';
import type { LineStop } from './line.js';
import { storyOrder, byDate, junctions, MAX_STOPS, type Junction, type Level, type Stop } from './order.js';

export type Order = 'release' | 'story';

/** What the rider's list says about a show, as far as the line needs it. */
export type Listed = Pick<MediaList, 'status' | 'progress'>;

export interface ItineraryInput {
  /** The line's stops, each with its train service (getLine()). */
  stops: readonly LineStop[];
  /** Other lines that branch off it (getLine()). */
  transfers: readonly Stop[];
  /** The crawl stopped at MAX_STOPS, so the line is incomplete (getLine()). */
  capped?: boolean;
  order: Order;
  service: Level;
  /**
   * The rider's list as the page knows it, keyed by show id: the entries it read for the line's stops and transfers,
   * plus what a + Planning or Check list since told it. Empty for a guest, someone with none of these shows, or a list
   * that couldn't be read. Any entry at all, a transfer's included, counts as having ridden this line before.
   */
  list: ReadonlyMap<number, Listed>;
  /** Shows a + Planning may or may not have added (AniList never confirmed it): they offer Check list, not + Planning. */
  uncertain?: ReadonlySet<number>;
  /** Episodes a day the rider means to watch. */
  perDay: number;
  /** Now, in milliseconds since 1970, for the arrival day. */
  now: number;
  /**
   * Stops the rider added back to this route by show id: ones the service leaves out that they ride anyway, on the
   * same service. An id that isn't a stop on this line, or one the service already rides, changes nothing.
   */
  added?: ReadonlySet<number> | undefined;
}

/**
 * Where a stop's episode count comes from. Only `anilist` is AniList's own total; the rest are what the line assumes.
 *   aired: still airing without a total, so the episodes out so far (the next one's number less one)
 *   movie: a movie without a total counts as one
 *   unreleased: not out yet, so nothing to watch (even if AniList has a planned total)
 *   unknown: no total and nothing to go on, so 0
 */
export type EpisodeBasis = 'anilist' | 'aired' | 'movie' | 'unreleased' | 'unknown';
/** Where an episode's length comes from: AniList's, or assumed (100 minutes for a movie, 24 for anything else). */
export type LengthBasis = 'anilist' | 'assumed';
/** A stop on the share card: ridden, where the rider is, still to ride, a recap not ridden (nor added back), or not out yet. */
export type CardState = 'done' | 'here' | 'todo' | 'recap' | 'soon';
/** The list slot under a stop: the status it has on the list, + Planning (absent), or Check list (uncertain). */
export type Slot = 'listed' | 'absent' | 'uncertain';

export interface ItineraryStop {
  stop: LineStop;
  /** The rider's entry for it, if the list has one. */
  entry: Listed | undefined;
  /** Episodes this stop counts for, and where that number comes from. */
  episodes: number;
  episodesFrom: EpisodeBasis;
  /** Minutes an episode, and where that number comes from. */
  length: number;
  lengthFrom: LengthBasis;
  /** Episodes ridden: all of them once completed or rewatching, otherwise the progress, at most `episodes`. */
  seen: number;
  /** Counts towards the totals and progress: every stop but a recap, and a recap the rider added back. */
  counted: boolean;
  /** Ridden in full: on the list, every episode seen, and at least one to see. */
  ridden: boolean;
  /** The rider's next stop ("You are here"). */
  here: boolean;
  card: CardState;
  slot: Slot;
  /** Other lines that branch off after this stop, as the view shows it. */
  junctions: Junction[];
  /** On this route only because the rider added it back: the service leaves it out. */
  added: boolean;
}

/** A stop the view leaves out, with the reason its train service gives, if any. */
export interface Omitted { stop: LineStop; level: Level; why?: string | undefined }
/** A stop the service leaves out, why in a sentence that tells nothing of the story, and whether the rider added it back. */
export interface Skipped extends Omitted { reason: string; added: boolean }

export interface Itinerary {
  order: Order;
  service: Level;
  /** The stops the view shows, in its order. */
  stops: ItineraryStop[];
  /** The stops it leaves out (Express and Rapid skip some), in the same order: the skipped ones not added back. */
  omitted: Omitted[];
  /** Every stop the service skips, added back or not, in the view's order. */
  skipped: Skipped[];
  /** Ids of the stops added back that are on this route, in its order: the ones in `input.added` that count. */
  added: number[];
  /** Index in `stops` of the rider's next stop, or -1: no list, or nothing left to ride. */
  here: number;
  /** The rider's list has any entry for this line (stops or transfers). Progress and "You are here" need one. */
  history: boolean;
  /** Earliest and latest start year of the shown stops, or null when none has one. */
  years: { first: number; last: number } | null;
  /** Totals over the counted stops (recaps never count). Minutes are episodes times their length, assumed or not. */
  episodes: number;
  minutes: number;
  left: { episodes: number; minutes: number };
  ridden: { minutes: number };
  /**
   * Share of the line's minutes ridden, 0 to 100, rounded; null without a list or when the line has no minutes yet.
   * The progress bar draws null as 0 when there is a list.
   */
  progress: number | null;
  /** At `perDay` episodes a day: how many days the episodes left take, and the moment they'd be done. */
  arrival: { perDay: number; days: number; at: number };
  /** Shows Add all to Planning would ask about: shown, not recaps, not on the list and not uncertain. */
  planning: number[];
  /** Other versions and spin-offs that branch off the whole line. */
  transfers: { alternate: number; spinOff: number };
  capped: boolean;
}

const DAY = 864e5;
// a movie AniList gives no length for is assumed to run 100 minutes, an episode of anything else 24
const MOVIE_MINUTES = 100, EPISODE_MINUTES = 24;

/** The episodes a show counts for on a line, and where that number comes from. */
export function episodeCount(m: Pick<Stop, 'status' | 'episodes' | 'nextAiringEpisode' | 'format'>): { count: number; from: EpisodeBasis } {
  if (m.status === 'NOT_YET_RELEASED') return { count: 0, from: 'unreleased' };
  // a total of 0 is no total (as `||` always read it)
  if (m.episodes) return { count: m.episodes, from: 'anilist' };
  if (m.nextAiringEpisode) return { count: m.nextAiringEpisode.episode - 1, from: 'aired' };
  if (m.format === 'MOVIE') return { count: 1, from: 'movie' };
  return { count: 0, from: 'unknown' };
}

/** Minutes an episode of a show, and whether AniList said so or it is assumed. */
export function episodeLength(m: Pick<Stop, 'duration' | 'format'>): { minutes: number; from: LengthBasis } {
  if (m.duration) return { minutes: m.duration, from: 'anilist' };
  return { minutes: m.format === 'MOVIE' ? MOVIE_MINUTES : EPISODE_MINUTES, from: 'assumed' };
}

/** Episodes of a show ridden: every one once completed or rewatching (whatever the progress), else the progress, at most `count`. */
export function episodesSeen(entry: Listed | undefined, count: number): number {
  if (!entry) return 0;
  return entry.status === 'COMPLETED' || entry.status === 'REPEATING' ? count : Math.min(entry.progress || 0, count);
}

/**
 * Why a service leaves a stop out, as one sentence a rider can read before watching it: what kind of stop it is and
 * how many lists it is on, never what happens in it. Made from the reason its train service gives (service() in
 * order.ts); one this doesn't know is said as it is.
 */
export function skipReason(m: Pick<LineStop, 'role' | 'svc'>): string {
  const why = m.svc.why ?? '';
  // "lists vs main show: 3%" or "<1%": how many lists it is on, next to the main show's
  const share = /lists vs main show: (<?\d+%)$/.exec(why)?.[1]?.replace('<', 'under ');
  const lists = share && `on ${share} as many lists as the main show`;
  if (m.role === 'recap') return 'A recap of earlier episodes.';
  if (why.startsWith('inferred compilation')) return `Looks like a compilation of the TV series${lists ? `: ${lists}` : ''}.`;
  if (why === 'not out yet') return 'A side story that isn\'t out yet.';
  if (why === 'new, too early to judge') return 'A new side story: too early to tell how many fans watch it.';
  if (why === 'chibi comedy short') return 'A chibi comedy short.';
  const short = /^(\d+)-minute extra$/.exec(why)?.[1];
  if (short) return `A short extra, ${short} minutes an episode.`;
  if (why === 'list count unknown') return 'A side story with no list count to judge it by.';
  if (lists) return m.svc.level === 'rapid' ? `A side story ${lists}. Express keeps to the main story.` : `A side story ${lists}, so most riders skip it.`;
  return why ? `${why.charAt(0).toUpperCase()}${why.slice(1)}.` : 'Not on this service.';
}

/**
 * The stops a link adds back (its `add`, ids joined by commas), as the line page reads them: whole AniList ids only,
 * each once, at most MAX_STOPS of them. Anything else in it is ignored; whether an id is a skipped stop on the line is
 * buildItinerary's to say.
 */
export function readAdded(value: string | null | undefined): number[] {
  const ids = new Set<number>();
  for (const part of (value ?? '').split(',')) {
    if (!/^[1-9]\d{0,9}$/.test(part)) continue;
    const id = Number(part);
    if (id <= 2147483647) ids.add(id);
    if (ids.size >= MAX_STOPS) break;
  }
  return [...ids];
}
/** The stops added back as a link writes them: ids from smallest to largest, joined by commas. */
export const writeAdded = (ids: Iterable<number>): string => [...ids].sort((a, b) => a - b).join(',');

/** The line as ridden in one view (order and service) by one rider. */
export function buildItinerary(input: ItineraryInput): Itinerary {
  const { order, service, list, perDay, now } = input;
  const uncertain = input.uncertain ?? new Set<number>();
  const wanted = input.added ?? new Set<number>();
  const ordered = order === 'story' ? storyOrder([...input.stops]) : [...input.stops].sort(byDate);
  const rides = (m: LineStop) => service === 'local' || m.svc.level === 'express' || (service === 'rapid' && m.svc.level === 'rapid');
  // the rider's own exceptions: a stop the service skips rides anyway, and everything below counts it like any other
  const extra = (m: LineStop) => !rides(m) && wanted.has(m.id);
  const shown = ordered.filter(m => rides(m) || extra(m));
  const skipped = ordered.filter(m => !rides(m)).map((m): Skipped => ({ stop: m, level: m.svc.level, why: m.svc.why, reason: skipReason(m), added: extra(m) }));
  const omitted = skipped.filter(s => !s.added).map(({ stop, level, why }): Omitted => ({ stop, level, why }));
  const history = list.size > 0;

  const rows = shown.map(m => {
    const entry = list.get(m.id);
    const { count: episodes, from: episodesFrom } = episodeCount(m);
    const { minutes: length, from: lengthFrom } = episodeLength(m);
    const seen = episodesSeen(entry, episodes);
    const added = extra(m);
    // a recap never counts, unless the rider added it back: then they mean to ride it
    return { m, entry, episodes, episodesFrom, length, lengthFrom, seen, counted: m.role !== 'recap' || added, ridden: !!entry && seen >= episodes && episodes > 0, added };
  });
  const counted = rows.filter(r => r.counted);
  const sum = (f: (r: typeof rows[number]) => number) => counted.reduce((s, r) => s + f(r), 0);
  const episodes = sum(r => r.episodes), minutes = sum(r => r.episodes * r.length);
  const left = { episodes: sum(r => r.episodes - r.seen), minutes: sum(r => (r.episodes - r.seen) * r.length) };
  const ridden = minutes - left.minutes;
  // the first stop still to ride that can be ridden: not a recap and out already (one not out counts 0 episodes, so
  // has none left either; the status says it plainly)
  const here = history ? rows.findIndex(r => r.counted && r.m.status !== 'NOT_YET_RELEASED' && r.seen < r.episodes) : -1;

  const branches = junctions(shown, ordered, [...input.transfers]);
  const stops = rows.map(({ m, ...r }, i): ItineraryStop => ({
    stop: m, ...r,
    here: i === here,
    card: i === here ? 'here' : m.status === 'NOT_YET_RELEASED' ? 'soon' : r.ridden ? 'done' : !r.counted ? 'recap' : 'todo',
    slot: r.entry ? 'listed' : uncertain.has(m.id) ? 'uncertain' : 'absent',
    junctions: branches.get(m.id) ?? [],
  }));

  const years = shown.map(m => m.startDate?.year).filter((y): y is number => !!y);
  const days = Math.ceil(left.episodes / perDay);
  const alternate = input.transfers.filter(t => t.role === 'Alternate version').length;
  return {
    order, service, stops, omitted, skipped, added: stops.filter(s => s.added).map(s => s.stop.id), here, history,
    years: years.length ? { first: Math.min(...years), last: Math.max(...years) } : null,
    episodes, minutes, left, ridden: { minutes: ridden },
    progress: history && minutes ? Math.round((ridden / minutes) * 100) : null,
    arrival: { perDay, days, at: now + days * DAY },
    planning: stops.filter(s => s.counted && s.slot === 'absent').map(s => s.stop.id),
    transfers: { alternate, spinOff: input.transfers.length - alternate },
    capped: !!input.capped,
  };
}
