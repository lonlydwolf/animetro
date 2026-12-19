// The episodes feature as screens see it: a show's episode list (rows, with titles from kitsu), what fits in the time
// you have (fit), the one show to watch next (nextDeparture), what Welcome Back Carriage recaps (recap), and what airs
// when (departures). Screens import this file only.
export { rows, airedCount, epState, episodeTotal, type EpisodeRow, type EpState } from './rows.js';
export { kitsuId, kitsuRange, PAGE, type KitsuEpisode } from './kitsu.js';
export { fit, remaining, type Remaining } from './fit.js';
export { nextDeparture, type NextDeparture } from './next-departure.js';
export { recapMode, lastStops, ago, epTitle, stopsFromKitsu, type FindKitsu, type RecapEntry, type RecapMedia } from './recap.js';
export { departures, type Departure } from './departures.js';
