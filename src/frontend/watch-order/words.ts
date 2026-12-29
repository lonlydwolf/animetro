// What the line page says about a line, in words, and the view its address asks for. No DOM and no start-up, so plain
// Node can test it; the numbers come from buildItinerary().
import type { ItineraryStop, Itinerary, Level, Order } from '../../backend/watch-order/index.js';
import { readAdded, writeAdded } from '../../backend/watch-order/index.js';
import { FORMAT, minutes, countdown } from '../shell/labels.js';

const SERVICES: readonly Level[] = ['express', 'rapid', 'local'];
export const isLevel = (s: string | null | undefined): s is Level => SERVICES.includes(s as Level);
export const NAME = { express: 'Express', rapid: 'Rapid', local: 'Local' } satisfies Record<Level, string>;
const s = (n: number): string => (n === 1 ? '' : 's'); // a plural's ending
export const NOTE = { express: 'Express: only the main story, the TV seasons and movies that continue it.', rapid: 'Rapid: the main story plus the extras most fans watch.', local: 'Local: every stop. Extras most people skip are labelled.' } satisfies Record<Level, string>;

export interface View { order: Order; service: Level; added: Set<number> }
// order: release | story; stops: express | rapid | local (old links said "all", which is local). Anything else a link
// says is the default: release order, on the Rapid. add: skipped stops the rider added back to this route, by show id.
export function readView(p: URLSearchParams): View {
  const asked = p.get('stops');
  return {
    order: p.get('order') === 'story' ? 'story' : 'release', service: isLevel(asked) ? asked : asked === 'all' ? 'local' : 'rapid',
    added: new Set(readAdded(p.get('add'))),
  };
}
// The address says what is drawn, so a reload or Copy link gets the same line: an order or service the link asked for
// (in `from`) is written as the one on screen, which for a value the page doesn't know is the default; one it didn't ask
// for stays out until a button is pressed. The stops added back are written while there are any, and only those that
// count once the line is drawn (render()). Read when the address is written, never from a copy taken before a wait.
export function withView(p: URLSearchParams, view: View, from: URLSearchParams = p): URLSearchParams {
  if (from.has('order')) p.set('order', view.order);
  if (from.has('stops')) p.set('stops', view.service);
  if (view.added.size) p.set('add', writeAdded(view.added)); else p.delete('add');
  return p;
}

// A stop's format, season and length. The totals count it as this: AniList's numbers, or what they guess (the same 24 or
// 100 minutes they add up)
export function stopMeta({ stop: m, episodes: eps, length, guessed }: ItineraryStop): string[] {
  const counts = guessed === 'episodes' ? ['episode count unknown']
    : guessed === 'length' ? [m.format !== 'MOVIE' && `${eps} episode${s(eps)}`, `length unknown, assumed ${length} min`]
    : [eps && m.format !== 'MOVIE' ? `${eps} × ${length}m` : m.format === 'MOVIE' && m.duration ? `${m.duration} min` : ''];
  return [FORMAT[m.format ?? ''], m.season ? `${m.season.charAt(0) + m.season.slice(1).toLowerCase()} ${m.seasonYear}` : m.startDate?.year, ...counts].filter(Boolean).map(String);
}
// A stop on air: how many of its episodes are out, when AniList has a total to say that of, and the next one
export const onAir = ({ stop: m, episodes: eps, aired }: ItineraryStop): string => (m.status === 'RELEASING' && m.nextAiringEpisode
  ? `${aired === null ? '' : `${aired} of ${eps} out · `}Ep ${m.nextAiringEpisode.episode} in ${countdown(m.nextAiringEpisode.timeUntilAiring ?? 0)}` : '');

// How far the rider is: a share only of a whole line with minutes; a partial line says what was ridden of how much at least
export function progressed(it: Itinerary): string {
  const ridden = `${it.ridden.estimated ? 'about ' : ''}${minutes(it.ridden.minutes)}`;
  return it.progress !== null ? `${it.estimated ? 'about ' : ''}${it.progress}% of the line ridden (${ridden}).`
    : `${!it.minutes ? 'no ride time yet' : it.ridden.minutes ? `${ridden} ridden of at least ${minutes(it.minutes)}` : 'nothing ridden yet'}.`;
}
// How many stops the service skips, less those added back
export function skipCount(it: Itinerary): string {
  const left = it.omitted.length, back = it.added.length;
  return left ? `${left} stop${s(left)} skipped${back ? `, ${back} added back` : ''}` : `${back} skipped stop${s(back)} added back`;
}

// The line's totals in words, qualified by what the itinerary says of them: a capped line has more stops than these
// ("120+"), a partial one at least these episodes and minutes, and one with lengths guessed about this much ride time.
// The page, what a screen reader hears and the share card all say them this way.
export function totals(it: Itinerary): Record<'stops' | 'episodes' | 'ride', { q: string; n: string; unit: string }> {
  const floor = it.partial ? 'at least' : '';
  return {
    stops: { q: '', n: `${it.count.stops}${it.capped ? '+' : ''}`, unit: `stop${it.capped ? 's' : s(it.count.stops)}` },
    episodes: { q: floor, n: String(it.episodes), unit: `episode${s(it.episodes)}` },
    ride: { q: floor || (it.estimated ? 'about' : ''), n: minutes(it.minutes), unit: 'ride time' },
  };
}
export const facts = (it: Itinerary): string[] => Object.values(totals(it)).map(t => [t.q, t.n, t.unit].filter(Boolean).join(' '));
// The share card's, which has the stops still to come in brackets and the order at the end
export const cardFacts = (it: Itinerary): string[] => facts(it).map((f, i) => (i === 0 && it.count.coming ? `${f} (+${it.count.coming} coming)` : f)).concat(it.order === 'story' ? 'story order' : 'release order');
// What the totals rest on guesses about, in a line under them: lengths assumed, and stops counted as 0 for want of a count
export function guesses(it: Itinerary): string {
  const { estimated: e, unknown: u } = it;
  return [e && (e === 1 ? '1 stop\'s length is estimated' : `${e} stops' lengths are estimated`),
    u && (u === 1 ? '1 stop has no episode count' : `${u} stops have no episode count`)].filter(Boolean).join(' · ');
}

const MORE = 'More of this line is still to come.';
// When the rider gets to the end of the line at their pace, or, while a stop is still airing, when they are caught up
// with what is out, and how much is still to come: one episode a week is what the page assumes, not a schedule. How many
// more a stop has isn't always known (airsOn): then the line only says that more is coming, or at least how many.
// A partial line (capped, or a stop without an episode count) has more to ride than it counts: at least that many
// episodes left, and the day is the earliest it could be.
export function arrival(it: Itinerary): string {
  const { left, toAir, airsOn, history, partial } = it, { days, at, perDay } = it.arrival;
  // nothing out yet is nothing ridden: no arrival to give
  if (!left.episodes) return !history || !it.minutes ? '' : partial ? 'You have ridden every episode counted so far.'
    // everything counted is seen, but a stop airs on, or isn't out yet
    : it.complete ? 'You have ridden the whole line. Nice.' : `You're caught up. ${MORE}`;
  const date = `<b>${new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</b>, ${days} day${s(days)} from now.`;
  const on = partial ? 'no earlier than' : 'on';
  const lead = history ? `${partial ? 'At least ' : ''}${left.episodes} episode${s(left.episodes)} left. ` : '';
  if (!toAir.episodes && !airsOn) return `${lead}At ${perDay} a day you arrive ${on} ${date}`;
  const least = airsOn ? 'At least ' : '';
  const still = !toAir.episodes ? MORE : toAir.episodes === 1 ? `${least}1 episode is still to air.`
    : `${least}${toAir.episodes} episodes are still to air${toAir.stops > 1 ? ` on ${toAir.stops} stops, one a week on each.` : ', one a week.'}`;
  if (!left.out) return history ? `You're caught up${partial ? ' on every episode counted' : ''}. ${still}` : still;
  return `${lead}At ${perDay} a day you'll be caught up ${on} ${date} ${still}`;
}
