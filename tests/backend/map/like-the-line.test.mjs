// My map gives each station the train service the line page gives the same stop: both ask the made-up AniList
// (tests/support/services/anilist.mjs) with their real queries, so a field one of them doesn't ask for shows up here.
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../../support/world.mjs';
import { addNightFerry, putEntries, FERRY } from '../../support/watch-order.mjs';
import { mapList, franchises, ride } from '../../../web/js/backend/map/index.js';
import { getLine } from '../../../web/js/backend/watch-order/line.js';

const world = new World();
const s = addNightFerry(world.shows);
const rider = world.accounts.rider;
// the finale isn't on the list (a station from a relation's node), the chibi extra is (a station from the entry itself)
putEntries(rider, [[s.ferry, 'COMPLETED', 12], [s.ferry2, 'COMPLETED', 12], [s.minis, 'COMPLETED', 4]]);
globalThis.fetch = async (url, { method, headers, body }) => {
  const r = await world.handle({ service: 'anilist', method, url: new URL(url), headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])), body });
  return new Response(r.body, { status: r.status, headers: r.headers });
};
const now = new Date(2026, 4, 12);
const ferryLine = async () => franchises((await mapList(rider.id)).entries, now).find(l => l.stations.some(x => x.id === FERRY.ferry));

test('a chained finale special rides the Express and a chibi extra the Local, on My map as on the line page', async () => {
  const map = await ferryLine();
  const line = await getLine(FERRY.ferry);
  const services = stops => Object.fromEntries(stops.map(x => [x.id, x.svc.level ?? x.svc]).sort((a, b) => a[0] - b[0]));
  assert.deepEqual(services(map.stations), services(line.stops), 'the same service for every stop');
  assert.deepEqual(services(map.stations), { 9701: 'express', 9702: 'express', 9703: 'express', 9704: 'local', 9705: 'rapid' });
  assert.deepEqual(ride(map, 'express').stations.map(x => x.id), [FERRY.ferry, FERRY.ferry2, FERRY.finale]);
  assert.deepEqual(ride(map, 'rapid').stations.map(x => x.id), [FERRY.ferry, FERRY.harbor, FERRY.ferry2, FERRY.finale]);
});
