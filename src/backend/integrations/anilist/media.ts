// A show as AniList describes it: its name, its relations, how many episodes it has, and the fields a card needs. No
// network and no start-up, so any module (a pure rule, a screen, a test in plain Node) can use it without loading
// gql.ts and the login.
import type { Media, Relation } from './types.js';

// A show's name as Animetro shows it: English if AniList has one, else romaji.
export const title = (m: Pick<Media, 'title'> | null | undefined): string => m?.title?.english || m?.title?.romaji || 'Untitled';

/** A show's relations that say both what they lead to and how. AniList's other edges are left out. */
export const relations = (m: Pick<Media, 'relations'> | null | undefined): Relation[] =>
  (m?.relations?.edges ?? []).filter((e): e is Relation => !!e?.node && !!e.relationType);

/** What the episode counts below are worked out from. A query that wants them asks for all three. */
export type Counted = Pick<Media, 'status' | 'episodes' | 'nextAiringEpisode'>;

/** Finished or cancelled: nothing more is coming, whatever schedule it was left with. */
export const isOver = (m: Pick<Media, 'status'>): boolean => m.status === 'FINISHED' || m.status === 'CANCELLED';

/**
 * How many episodes a show ends with, or null while that isn't known: AniList has no total (or 0), or it has one that
 * the show has aired past, so it's out of date (12, with episode 15 next). A show that is over, or not out yet, keeps
 * its total: whatever its schedule says, it isn't airing past it.
 */
export const finalCount = (m: Counted | null | undefined): number | null =>
  (m?.episodes && (isOver(m) || m.status === 'NOT_YET_RELEASED' || (m.nextAiringEpisode?.episode ?? 0) <= m.episodes) ? m.episodes : null);

/** The final count, to print beside one of the show's episodes ("7 of 12"): null too beside an episode after it. */
export const finalCountAt = (m: Counted | null | undefined, episode: number): number | null => {
  const total = finalCount(m);
  return total && episode <= total ? total : null;
};

/** The episodes known of: the final count, or while there is none the ones out so far (0 if that isn't known either). */
export const episodesKnown = (m: Counted | null | undefined): number =>
  finalCount(m) ?? (m?.nextAiringEpisode ? m.nextAiringEpisode.episode - 1 : 0);

// What a query asks for to draw a card (the CardMedia type).
export const CARD = 'id title{english romaji} format status episodes duration seasonYear averageScore popularity genres coverImage{large color} isAdult nextAiringEpisode{episode}';
