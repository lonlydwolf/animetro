// The discovery feature as screens see it: For you's picks and how well each fits, Search's trending shows and next
// departures, Explore's filters and result pages, and the gacha's pulls and their rarity, with the ticket classes
// Explore and the gacha share. Screens import this file only; the modules beside it are how the answers are worked out.
export { isTicket, ticket, tickets, chosenTicket, type Ticket, type TicketKey, type BrowseChoice } from './filters.js';
export { forYou } from './for-you.js';
export type { Picks, Picked, Fit } from './picks.js';
export { whatsOn, type WhatsOn, type Soon } from './catalog.js';
export { filterOptions, browse, pull, type FilterOptions, type Pulled } from './catalog.js';
export { rarity, type Rarity, type PullChoice } from './gacha.js';
