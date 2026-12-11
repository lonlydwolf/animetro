// Ticket classes and Explore's variables run in plain Node: no tests/setup.mjs, so no page address, document or window.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isTicket, ticket, tickets, chosenTicket, ticketAdult, browseVars } from '../../../web/js/backend/discovery/filters.js';

test('runs without the browser stand-ins', () => {
  assert.equal(typeof location, 'undefined');
  assert.equal(typeof document, 'undefined');
  assert.equal(typeof window, 'undefined');
});

test('18+ only is offered once 18+ is on', () => {
  assert.deepEqual(tickets(false).map(([k]) => k), ['everyone', 'teen', 'mature']);
  assert.deepEqual(tickets(true).map(([k]) => k), ['everyone', 'teen', 'mature', 'adult']);
});

test("Mature's note follows the 18+ setting", () => {
  assert.equal(ticket('mature', false).note, 'Anything except 18+ titles');
  assert.equal(ticket('mature', true).note, 'Anything goes, 18+ included');
  assert.equal(tickets(true).find(([k]) => k === 'mature')[1].note, 'Anything goes, 18+ included');
  assert.equal(ticket('teen', true).note, 'No fan service or nudity');
});

test('a class keeps what it leaves out', () => {
  assert.deepEqual(ticket('everyone', false).genre_not_in, ['Ecchi', 'Hentai', 'Horror']);
  assert.deepEqual(ticket('teen', false).tag_not_in, ['Nudity']);
  assert.deepEqual(ticket('mature', false).genre_not_in, []);
});

test('an address can only pick a class the rider may use', () => {
  assert.equal(chosenTicket('teen', false), 'teen');
  assert.equal(chosenTicket('adult', false), 'mature');
  assert.equal(chosenTicket('adult', true), 'adult');
  assert.equal(chosenTicket('nonsense', true), 'mature');
  assert.equal(chosenTicket(undefined, true), 'mature');
  assert.equal(chosenTicket('toString', true), 'mature');
  assert.equal(isTicket('hasOwnProperty'), false);
});

test("AniList's isAdult: the class's own rule, else hidden unless 18+ is on", () => {
  assert.equal(ticketAdult(ticket('teen', true), true), false);
  assert.equal(ticketAdult(ticket('adult', true), true), true);
  assert.equal(ticketAdult(ticket('mature', false), false), false);
  assert.equal(ticketAdult(ticket('mature', true), true), undefined);
});

const choice = (over = {}) => ({ q: '', genres: [], tags: [], ticket: 'mature', format: '', status: null, season: '', year: 0, score: 0, sort: 'POPULARITY_DESC', ...over });

test("Explore's variables: an empty field doesn't filter", () => {
  assert.deepEqual(browseVars(choice(), false), {
    adult: false, search: undefined, genre_in: undefined, tag_in: undefined, genre_not_in: undefined, tag_not_in: undefined,
    format: undefined, status: undefined, season: undefined, seasonYear: undefined, score: undefined, sort: ['POPULARITY_DESC'],
  });
  assert.equal(browseVars(choice({ year: NaN }), false).seasonYear, undefined, 'a year field that is not a number');
});

test("Explore's variables: what was picked, and the ticket's exclusions", () => {
  const v = browseVars(choice({ q: 'frieren', genres: ['Drama'], tags: ['Magic'], ticket: 'teen', format: 'TV', status: 'FINISHED', season: 'FALL', year: 2023, score: 70 }), true);
  assert.deepEqual(v, {
    adult: false, search: 'frieren', genre_in: ['Drama'], tag_in: ['Magic'], genre_not_in: ['Ecchi', 'Hentai'], tag_not_in: ['Nudity'],
    format: 'TV', status: 'FINISHED', season: 'FALL', seasonYear: 2023, score: 70, sort: ['SEARCH_MATCH', 'POPULARITY_DESC'],
  });
});

test("Explore's variables: the Hentai genre asks for 18+, Mature follows the 18+ setting", () => {
  assert.equal(browseVars(choice({ genres: ['Hentai'] }), false).adult, true);
  assert.equal(browseVars(choice(), true).adult, undefined);
  assert.equal(browseVars(choice({ ticket: 'adult' }), true).adult, true);
});
