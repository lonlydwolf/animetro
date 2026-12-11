// A show as AniList describes it: its name, its relations, and the fields a card needs. No network and no start-up, so
// any module (a pure rule, a screen, a test in plain Node) can use it without loading gql.ts and the login.
import type { Media, Relation } from './types.js';

// A show's name as Animetro shows it: English if AniList has one, else romaji.
export const title = (m: Pick<Media, 'title'> | null | undefined): string => m?.title?.english || m?.title?.romaji || 'Untitled';

/** A show's relations that say both what they lead to and how. AniList's other edges are left out. */
export const relations = (m: Pick<Media, 'relations'> | null | undefined): Relation[] =>
  (m?.relations?.edges ?? []).filter((e): e is Relation => !!e?.node && !!e.relationType);

// What a query asks for to draw a card (the CardMedia type).
export const CARD = 'id title{english romaji} format status episodes duration seasonYear averageScore popularity genres coverImage{large color} isAdult';
