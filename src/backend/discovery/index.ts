// The discovery feature as screens see it: For you asks here for its picks and how well each fits, Search asks what's on, Explore and the
// gacha ask which ticket classes there are and what they let through, and the gacha counts its matches here.
// Screens import this file only; the modules beside it are how the answers are worked out.
export { isTicket, ticket, tickets, chosenTicket, ticketAdult, type Ticket, type TicketKey, type BrowseChoice } from './filters.js';
export { countPages } from './probe.js';
export { forYou } from './for-you.js';
export type { Picks, Picked, Fit } from './picks.js';
export { whatsOn, type WhatsOn, type Soon } from './catalog.js';
export { filterOptions, browse, type FilterOptions } from './catalog.js';
