// The anime feature as screens see it: a show's details, its streaming links, the unofficial sites that may have it,
// and its trailer. Screens import this file only.
export { getAnime, streamingEpisodes, type AnimeMedia, type CastEdge, type Recommended } from './show.js';
export { siteLinks, type SiteLink } from './streams.js';
export { youtubeId } from './trailer.js';
