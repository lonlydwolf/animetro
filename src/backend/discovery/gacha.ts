// The gacha's rules: what a pull may land on, and how rare a show is. Pure functions, with no DOM, storage or
// network, so they run in plain Node (tests/backend/discovery/gacha.test.mjs). The pulls themselves are catalog.ts;
// the rider's 18+ setting comes in as `adult`.
import type { CardMedia } from '../integrations/anilist/types.js';
import { ticket, ticketAdult, type TicketKey } from './filters.js';

/** What a rider set on the machine: a ticket class, a genre ('' for any) and an era ('1990-2000', '' for any). */
export interface PullChoice { ticket: TicketKey; genre: string; era: string }
/** AniList's variables for a pull (all but `not`, which catalog.ts adds for "new to me"). */
export function pullVars(c: PullChoice, adult: boolean) {
  const t = ticket(c.ticket, adult);
  const [a, b] = (c.era || '').split('-').map(Number);
  const isAdult = c.genre === 'Hentai' ? true : ticketAdult(t, adult);
  return {
    adult: isAdult,
    pop: isAdult ? 300 : 2500, // 18+ titles have far fewer viewers
    genre: c.genre || undefined,
    gnot: t.genre_not_in.length ? t.genre_not_in : undefined,
    tnot: t.tag_not_in.length ? t.tag_not_in : undefined,
    from: a ? a * 10000 : undefined,
    to: b ? b * 10000 : undefined,
  };
}

export type Rarity = 'SSR' | 'SR' | 'R' | 'N';
/** A pulled show's rarity: SSR is a hidden gem (80%+ and under 60,000 viewers), then by score alone. */
export const rarity = (m: CardMedia & { popularity?: number | null }): Rarity => {
  const score = m.averageScore ?? 0;
  return score >= 80 && (m.popularity ?? 0) < 60000 ? 'SSR' : score >= 78 ? 'SR' : score >= 68 ? 'R' : 'N';
};
