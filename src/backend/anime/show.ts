// A show as the anime page shows it: everything AniList knows about it (details, cast, rankings, recommendations,
// what airs next) in one request, and its streaming links per episode, asked for separately when the Episodes tab
// opens. Your own entry for the show is backend/library's (riderList).
import type { Airing, CharacterEdge, ExternalLink, Media, MediaEdge, MediaRank, MediaTag, MediaTitle, StreamingEpisode, Studio } from '../../anilist.js';
import { gql, CARD } from '../../api.js';

const Q = `query($id:Int){ Media(id:$id,type:ANIME){
  id idMal title{english romaji native} synonyms format status episodes duration season seasonYear source countryOfOrigin
  startDate{year month day} endDate{year month day} averageScore meanScore popularity favourites genres isAdult
  description bannerImage coverImage{extraLarge color} siteUrl hashtag
  studios(isMain:true){nodes{name}}
  trailer{id site}
  nextAiringEpisode{episode airingAt}
  airingSchedule(notYetAired:true,perPage:25){nodes{episode airingAt}}
  tags{name rank isMediaSpoiler}
  rankings{rank type allTime context year season}
  externalLinks{site url type color icon}
  stats{scoreDistribution{score amount}}
  characters(sort:[ROLE,RELEVANCE],perPage:12){edges{role node{name{full} image{medium}} voiceActors(language:JAPANESE){name{full} image{medium}}}}
  recommendations(perPage:14,sort:RATING_DESC){nodes{rating mediaRecommendation{${CARD}}}}
  relations{edges{relationType(version:2)}}
}}`;

// The show as Q asks for it. AniList sends every list Q selects (empty when there's nothing), so those aren't optional.
export interface CastEdge {
  role?: CharacterEdge['role'];
  node: { name: { full?: string | null }; image?: { medium?: string | null } | null };
  voiceActors: { name: { full?: string | null }; image?: { medium?: string | null } | null }[];
}
/** A recommended show, with the fields a card needs (CARD). */
export type Recommended = Pick<Media, 'id' | 'title' | 'format' | 'seasonYear' | 'episodes' | 'averageScore' | 'coverImage' | 'isAdult'>;
type Listed = 'nextAiringEpisode' | 'title' | 'genres' | 'tags' | 'studios' | 'airingSchedule' | 'rankings' | 'externalLinks' | 'stats' | 'characters' | 'recommendations' | 'relations';
export type AnimeMedia = Omit<Media, Listed> & {
  nextAiringEpisode?: Airing | null;
  title: MediaTitle; genres: string[]; tags: MediaTag[]; studios: { nodes: Studio[] }; airingSchedule: { nodes: Airing[] };
  rankings: MediaRank[]; externalLinks: ExternalLink[]; stats: { scoreDistribution: { score: number; amount: number }[] };
  characters: { edges: CastEdge[] }; recommendations: { nodes: { mediaRecommendation: Recommended | null }[] };
  relations: { edges: (Pick<MediaEdge, 'relationType'> | null)[] | null } | null;
};

export const getAnime = (id: number): Promise<AnimeMedia> => gql<{ Media: AnimeMedia }>(Q, { id }).then(d => d.Media);

// AniList's streaming links per episode (Crunchyroll and the like); none is an empty list.
export const streamingEpisodes = (id: number): Promise<StreamingEpisode[]> =>
  gql<{ Media: { streamingEpisodes: StreamingEpisode[] | null } }>('query($id:Int){Media(id:$id){streamingEpisodes{title thumbnail url site}}}', { id })
    .then(d => d.Media.streamingEpisodes ?? []);
