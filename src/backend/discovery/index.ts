// The discovery feature as screens see it: For you asks here how well a show fits a rider's taste, Explore and the
// gacha ask which ticket classes there are and what they let through, and the gacha counts its matches here.
// Screens import this file only; the modules beside it are how the answers are worked out.
export { taste, match, type Taste } from './taste.js';
export { isTicket, ticket, tickets, chosenTicket, ticketAdult, type Ticket, type TicketKey } from './filters.js';
export { countPages } from './probe.js';
