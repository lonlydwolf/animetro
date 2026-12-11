// A show's name as Animetro shows it: English if AniList has one, else romaji. No imports beyond types, so any
// module (a pure rule, a test in plain Node) can use it without loading api.ts and its login start-up.
import type { Media } from './anilist.js';

export const title = (m: Pick<Media, 'title'> | null | undefined): string => m?.title?.english || m?.title?.romaji || 'Untitled';
