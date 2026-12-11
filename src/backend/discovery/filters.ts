// What the browsing filters let through. Ticket classes: AniList has no official age rating, so Explore and the gacha
// estimate one from genres and tags. And Explore's choices as AniList's variables.
// Pure functions, with no DOM, storage or network, so they run in plain Node (tests/backend/discovery/filters.test.mjs).
// The rider's 18+ setting comes in as `adult`.

// isAdult: false = never 18+, true = only 18+, undefined = follow the rider's 18+ setting.
export interface Ticket {
  readonly label: string;
  readonly note: string;
  readonly isAdult?: boolean;
  readonly gated?: boolean;
  readonly genre_not_in: readonly string[];
  readonly tag_not_in: readonly string[];
}
export type TicketKey = 'everyone' | 'teen' | 'mature' | 'adult';
type Class = Omit<Ticket, 'note'> & { readonly note: string | ((adult: boolean) => string) };
const CLASSES: Readonly<Record<TicketKey, Class>> = {
  everyone: { label: 'Everyone', note: 'No horror, gore, nudity or fan service', isAdult: false, genre_not_in: ['Ecchi', 'Hentai', 'Horror'], tag_not_in: ['Gore', 'Nudity', 'Torture', 'Suicide', 'Cannibalism'] },
  teen: { label: 'Teen', note: 'No fan service or nudity', isAdult: false, genre_not_in: ['Ecchi', 'Hentai'], tag_not_in: ['Nudity'] },
  mature: { label: 'Mature', note: adult => (adult ? 'Anything goes, 18+ included' : 'Anything except 18+ titles'), genre_not_in: [], tag_not_in: [] },
  adult: { label: '18+ only', note: 'Only titles AniList marks as adult, mostly hentai', isAdult: true, gated: true, genre_not_in: [], tag_not_in: [] },
};

export const isTicket = (k: unknown): k is TicketKey => typeof k === 'string' && Object.hasOwn(CLASSES, k);
/** The ticket class `key`, with its note as the rider's 18+ setting words it. */
export function ticket(key: TicketKey, adult: boolean): Ticket {
  const { note, ...t } = CLASSES[key];
  return { ...t, note: typeof note === 'function' ? note(adult) : note };
}
/** The classes a rider can pick: 18+ only appears once 18+ is on. */
export const tickets = (adult: boolean): [TicketKey, Ticket][] =>
  (Object.keys(CLASSES) as TicketKey[]).filter(k => !CLASSES[k].gated || adult).map(k => [k, ticket(k, adult)]);
/** The class a page address asked for, if the rider may pick it; otherwise Mature. */
export const chosenTicket = (asked: unknown, adult: boolean): TicketKey => (isTicket(asked) && (!CLASSES[asked].gated || adult) ? asked : 'mature');
/** AniList's isAdult argument for a class: its own rule, else false unless 18+ is on (undefined allows everything). */
export const ticketAdult = (t: Ticket, adult: boolean): boolean | undefined => t.isAdult ?? (adult ? undefined : false);

/** What a rider picked on Explore's filters, as the form holds it (an empty field is '' or null). */
export interface BrowseChoice {
  q: string | null; genres: string[]; tags: string[]; ticket: TicketKey;
  format: string | null; status: string | null; season: string | null; year: number; score: number; sort: string | null;
}
/** AniList's variables for Explore's query. An empty field is left out (undefined), so it doesn't filter. Picking
 * the Hentai genre asks for 18+ titles whatever the ticket says. */
export function browseVars(c: BrowseChoice, adult: boolean) {
  const t = ticket(c.ticket, adult);
  const or = <T>(v: T) => v || undefined;
  return {
    adult: c.genres.includes('Hentai') ? true : ticketAdult(t, adult),
    search: or(c.q),
    genre_in: or(c.genres.length && c.genres), tag_in: or(c.tags.length && c.tags),
    genre_not_in: or(t.genre_not_in.length && t.genre_not_in), tag_not_in: or(t.tag_not_in.length && t.tag_not_in),
    format: or(c.format), status: or(c.status), season: or(c.season), seasonYear: or(c.year),
    score: or(c.score), sort: c.q ? ['SEARCH_MATCH', c.sort] : [c.sort],
  };
}
