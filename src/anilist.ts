// The parts of AniList's GraphQL schema Animetro asks for, as TypeScript types. Types only: nothing here exists at
// runtime. Each query selects a different handful of fields, so every field but `id` is optional, and AniList can
// answer null for most of them, so those that it does are `| null` too. A page that relies on a field being there
// says so with its query's own type (see gql<T>() in api.ts).

export type MediaFormat = 'TV' | 'TV_SHORT' | 'MOVIE' | 'SPECIAL' | 'OVA' | 'ONA' | 'MUSIC' | 'MANGA' | 'NOVEL' | 'ONE_SHOT';
export type MediaStatus = 'FINISHED' | 'RELEASING' | 'NOT_YET_RELEASED' | 'CANCELLED' | 'HIATUS';
export type MediaSeason = 'WINTER' | 'SPRING' | 'SUMMER' | 'FALL';
export type MediaListStatus = 'CURRENT' | 'PLANNING' | 'COMPLETED' | 'DROPPED' | 'PAUSED' | 'REPEATING';
export type ScoreFormat = 'POINT_100' | 'POINT_10_DECIMAL' | 'POINT_10' | 'POINT_5' | 'POINT_3';
export type MediaRelation =
  | 'ADAPTATION' | 'PREQUEL' | 'SEQUEL' | 'PARENT' | 'SIDE_STORY' | 'CHARACTER' | 'SUMMARY' | 'ALTERNATIVE'
  | 'SPIN_OFF' | 'OTHER' | 'SOURCE' | 'COMPILATION' | 'CONTAINS';

/** AniList's FuzzyDate: any part can be missing. */
export interface FuzzyDate {
  year?: number | null;
  month?: number | null;
  day?: number | null;
}

export interface MediaTitle {
  english?: string | null;
  romaji?: string | null;
  native?: string | null;
}

export interface CoverImage {
  extraLarge?: string | null;
  large?: string | null;
  medium?: string | null;
  color?: string | null;
}

export interface MediaTag {
  id?: number;
  name: string;
  rank?: number | null;
  category?: string | null;
  description?: string | null;
  isMediaSpoiler?: boolean | null;
  isGeneralSpoiler?: boolean | null;
  isAdult?: boolean | null;
}

export interface AiringEpisode {
  id?: number;
  episode: number;
  // each query asks for one or both of these, so neither is promised
  airingAt?: number;
  timeUntilAiring?: number;
  media?: Media | null;
}

/** A relation as AniList sends it. Either side can be null: a node AniList won't show, a relation it can't name. */
/** An airing episode from a query that asked for airingAt. */
export type Airing = AiringEpisode & { airingAt: number };

export interface MediaEdge {
  relationType?: MediaRelation | null;
  node?: Media | null;
}
/** A relation with both sides there: what relations() hands out. */
export interface Relation { relationType: MediaRelation; node: Media }
/** A show's relations that say both what they lead to and how. AniList's other edges are left out. */
export const relations = (m: Pick<Media, 'relations'> | null | undefined): Relation[] =>
  (m?.relations?.edges ?? []).filter((e): e is Relation => !!e?.node && !!e.relationType);

export interface Studio {
  id?: number;
  name: string;
  isAnimationStudio?: boolean;
}

export interface StreamingEpisode {
  title?: string | null;
  thumbnail?: string | null;
  url?: string | null;
  site?: string | null;
}

export interface MediaTrailer {
  id?: string | null;
  site?: string | null;
  thumbnail?: string | null;
}

export interface MediaRank {
  id?: number;
  rank: number;
  type: 'RATED' | 'POPULAR';
  format?: MediaFormat;
  year?: number | null;
  season?: MediaSeason | null;
  allTime?: boolean | null;
  context: string;
}

export interface ExternalLink {
  id?: number;
  url?: string | null;
  site: string;
  type?: string | null;
  language?: string | null;
  icon?: string | null;
  color?: string | null;
}

/** A Media as some query selected it. Only `id` is always asked for. */
export interface Media {
  id: number;
  idMal?: number | null;
  type?: 'ANIME' | 'MANGA' | null;
  title?: MediaTitle | null;
  format?: MediaFormat | null;
  status?: MediaStatus | null;
  description?: string | null;
  episodes?: number | null;
  duration?: number | null;
  season?: MediaSeason | null;
  seasonYear?: number | null;
  startDate?: FuzzyDate | null;
  endDate?: FuzzyDate | null;
  averageScore?: number | null;
  meanScore?: number | null;
  popularity?: number | null;
  favourites?: number | null;
  trending?: number | null;
  genres?: string[] | null;
  synonyms?: string[] | null;
  tags?: MediaTag[] | null;
  coverImage?: CoverImage | null;
  bannerImage?: string | null;
  isAdult?: boolean | null;
  isFavourite?: boolean;
  siteUrl?: string | null;
  countryOfOrigin?: string | null;
  source?: string | null;
  hashtag?: string | null;
  nextAiringEpisode?: AiringEpisode | null;
  airingSchedule?: { nodes?: (AiringEpisode | null)[] | null } | null;
  relations?: { edges?: (MediaEdge | null)[] | null } | null;
  studios?: { nodes?: Studio[] | null; edges?: { isMain: boolean; node: Studio | null }[] | null } | null;
  streamingEpisodes?: StreamingEpisode[] | null;
  trailer?: MediaTrailer | null;
  rankings?: (MediaRank | null)[] | null;
  externalLinks?: (ExternalLink | null)[] | null;
  stats?: {
    scoreDistribution?: { score: number; amount: number }[] | null;
    statusDistribution?: { status: MediaListStatus; amount: number }[] | null;
  } | null;
  characters?: { edges?: CharacterEdge[] | null } | null;
  recommendations?: { nodes?: ({ rating?: number | null; mediaRecommendation?: Media | null } | null)[] | null } | null;
  mediaListEntry?: MediaList | null;
}

export interface CharacterEdge {
  role?: 'MAIN' | 'SUPPORTING' | 'BACKGROUND' | null;
  node?: { id?: number; name?: { full?: string | null } | null; image?: { large?: string | null; medium?: string | null } | null } | null;
  voiceActors?: { id?: number; name?: { full?: string | null } | null; image?: { large?: string | null; medium?: string | null } | null; languageV2?: string | null }[] | null;
}

/** A list entry. Like Media, only what a query selected is there. */
export interface MediaList {
  id?: number;
  mediaId?: number;
  status?: MediaListStatus | null;
  score?: number | null;
  progress?: number | null;
  repeat?: number | null;
  notes?: string | null;
  private?: boolean | null;
  updatedAt?: number | null;
  createdAt?: number | null;
  startedAt?: FuzzyDate | null;
  completedAt?: FuzzyDate | null;
  media?: Media | null;
}

export interface MediaListGroup<E = MediaList> {
  name?: string | null;
  status?: MediaListStatus | null;
  isCustomList?: boolean | null;
  entries: E[];
}

export interface MediaListCollection<E = MediaList> {
  lists: MediaListGroup<E>[];
}

export interface PageInfo {
  total?: number;
  currentPage?: number;
  lastPage?: number;
  hasNextPage?: boolean;
  perPage?: number;
}

/** A ListActivity (the history feed): a list update the rider logged. */
export interface ListActivity {
  id: number;
  status?: string | null;
  progress?: string | number | null;
  createdAt: number;
  media?: Media | null;
}

export interface UserAvatar {
  large?: string | null;
  medium?: string | null;
}

/** The profile me() resolves to: AniList's User plus whether this page may save to its list. */
export interface User {
  id: number;
  name: string;
  avatar?: UserAvatar | null;
  bannerImage?: string | null;
  siteUrl?: string | null;
  options?: { profileColor?: string | null } | null;
}

export interface Rider extends User {
  canWrite: boolean;
}

// ---- User.statistics.anime -------------------------------------------------------------------------------
export interface StatCount {
  count: number;
  meanScore?: number;
  minutesWatched?: number;
}
export interface UserAnimeStatistics {
  count?: number;
  meanScore?: number;
  standardDeviation?: number;
  minutesWatched?: number;
  episodesWatched?: number;
  statuses?: (StatCount & { status: MediaListStatus })[];
  formats?: (StatCount & { format: MediaFormat })[];
  lengths?: (StatCount & { length: string | null })[];
  releaseYears?: (StatCount & { releaseYear: number })[];
  startYears?: (StatCount & { startYear: number })[];
  genres?: (StatCount & { genre: string })[];
  tags?: (StatCount & { tag: { name: string; category?: string | null } | null } | null)[];
  countries?: (StatCount & { country: string })[];
  studios?: (StatCount & { studio?: Studio })[];
  voiceActors?: (StatCount & { voiceActor?: { name?: { full?: string | null } } })[];
  staff?: (StatCount & { staff?: { name?: { full?: string | null } } })[];
  scores?: (StatCount & { score?: number })[]; // My pass asks for the counts only
}

/** A GraphQL error as AniList sends it. */
export interface GqlError {
  message: string;
  status?: number;
}

/** Helper: Media with some fields known to be present (selected and non-null). */
export type With<T, K extends keyof T> = T & { [P in K]-?: NonNullable<T[P]> };

/** A show with the fields a card needs (what api.ts's CARD asks for). */
export type CardMedia = Pick<Media, 'id' | 'title' | 'format' | 'seasonYear' | 'episodes' | 'averageScore' | 'coverImage' | 'isAdult'>;
