// What the Ticket stubs page asks AniList for (backend/history/tickets.ts). AniList is a stand-in fetch, so this goes
// through the real gql().
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ticketStubs } from '../../../web/js/backend/history/index.js';

const asked = [];
let answer = () => ({});
globalThis.fetch = async (_, opts) => {
  const body = JSON.parse(opts.body);
  asked.push(body);
  return new Response(JSON.stringify({ data: answer(body) }), { headers: { 'X-RateLimit-Remaining': '80' } });
};
const entry = (id, day, more = {}) => ({ status: 'COMPLETED', score: 80, repeat: 0, progress: 12, updatedAt: id, startedAt: {}, completedAt: { year: 2024, month: 1, day },
  media: { id, format: 'TV', episodes: 12, duration: 24, isAdult: false, title: { english: `Show ${id}` } }, ...more });

test("stubs from your completed and rewatching shows, scored in your format, 18+ numbered but shown only with 18+ on", async () => {
  answer = () => ({ User: { mediaListOptions: { scoreFormat: 'POINT_100' } }, list: { lists: [{ entries: [
    entry(1, 5), entry(2, 6, { media: { id: 2, format: 'TV', episodes: 12, duration: 24, isAdult: true, title: { english: 'Adult' } } }), entry(3, 7, { status: 'REPEATING', repeat: 1 }),
  ] }] } });
  const off = await ticketStubs(7, { adult: () => false });
  assert.match(asked.at(-1).query, /status_in:\[COMPLETED,REPEATING\]/);
  assert.deepEqual(asked.at(-1).variables, { u: 7 });
  assert.deepEqual(off.map(s => [s.id, s.no]), [[1, 1], [3, 3]]);
  assert.equal(off[0].score.text, '80');
  assert.equal(off[1].rewatch.now, true);
  const on = await ticketStubs(8, { adult: () => true });
  assert.deepEqual(on.map(s => s.no), [1, 2, 3]);
});
