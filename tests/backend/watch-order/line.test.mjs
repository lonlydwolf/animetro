// A line as the line page loads it (backend/watch-order/line.ts): finding the series a search names, and the line
// through a show. AniList is a stand-in fetch, so this goes through the real gql().
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LINE_QUERY, PROBES } from '../../live/probes.mjs';
import { refusal } from '../../support/recordings.mjs';
import { suggestSeries, findSeries, getLine } from '../../../web/js/backend/watch-order/index.js';

const asked = [];
let answer = () => ({});
globalThis.fetch = async (_, opts) => {
  const body = JSON.parse(opts.body);
  asked.push(body);
  return new Response(JSON.stringify({ data: answer(body) }), { headers: { 'X-RateLimit-Remaining': '80' } });
};
const show = (id, format, year, rel = {}, extra = {}) => ({
  id, format, popularity: 100, isAdult: false, status: 'FINISHED', episodes: 12, title: { romaji: `Show ${id}` }, startDate: { year, month: 1, day: 1 },
  relations: { edges: Object.entries(rel).flatMap(([type, ids]) => ids.map(n => ({ relationType: type, node: { id: n, type: 'ANIME' } }))) }, ...extra,
});

test('suggestSeries: every match, the closest title first, with 18+ results left out unless they are on', async () => {
  answer = () => ({ Page: { media: [{ id: 2, popularity: 10, title: { romaji: 'Mushishi Special' } }, { id: 1, popularity: 5, title: { romaji: 'Mushishi' } }] } });
  assert.deepEqual((await suggestSeries('mushishi')).map(m => m.id), [1, 2]);
  assert.deepEqual(asked.at(-1).variables, { s: 'mushishi', a: false });
  await suggestSeries('mushishi', { adult: () => true });
  assert.deepEqual(asked.at(-1).variables, { s: 'mushishi' }, 'adult on: isAdult left unset');
});

test('findSeries: the best match by title, with 18+ results left out unless they are on', async () => {
  answer = () => ({ Page: { media: [{ id: 2, popularity: 10, title: { romaji: 'Fate/Zero Special' } }, { id: 1, popularity: 5, title: { romaji: 'Fate/Zero' } }] } });
  assert.equal(await findSeries('Fate/Zero'), 1, 'an exact title wins over AniList\'s order');
  assert.deepEqual(asked.at(-1).variables, { s: 'Fate/Zero', a: false });
  await findSeries('Fate/Zero', { adult: () => true });
  assert.deepEqual(asked.at(-1).variables, { s: 'Fate/Zero' }, 'adult on: isAdult left unset');
  answer = () => ({ Page: { media: [] } });
  assert.equal(await findSeries('nothing'), undefined);
});

test('getLine: crawls from the show, sorts stops from transfers, and gives each stop its service', async () => {
  const db = new Map([
    [1, show(1, 'TV', 2010, { SEQUEL: [2], SPIN_OFF: [3] })],
    [2, show(2, 'TV', 2012, { PREQUEL: [1] })],
    [3, show(3, 'TV', 2015, { SOURCE: [1] })],
    [4, show(4, 'OVA', 2011, { SIDE_STORY: [1] }, { isAdult: true })],
  ]);
  db.get(1).relations.edges.push({ relationType: 'SIDE_STORY', node: { id: 4, type: 'ANIME' } });
  answer = ({ variables }) => ({ Page: { media: variables.ids.map(id => db.get(id)).filter(Boolean) } });
  const found = [];
  const line = await getLine(1, { found: n => found.push(n) });
  assert.equal(line.anchor.id, 1);
  assert.deepEqual(line.stops.map(s => s.id).sort(), [1, 2]);
  assert.deepEqual(line.transfers.map(s => s.id), [3]);
  assert.ok(line.stops.every(s => s.svc && ['express', 'rapid', 'local'].includes(s.svc.level)), 'every stop has a service');
  assert.equal(line.capped, false);
  assert.ok(found.length && found.at(-1) >= 2, 'found() heard the count');
  assert.match(asked.at(-1).query, /media\(id_in:\$ids,type:ANIME\)/);
  assert.equal(asked.at(-1).query, LINE_QUERY, 'what test:live asks AniList is what the line page asks');
  assert.equal(refusal({ service: 'anilist', ...PROBES.anilist.find(p => p.name === 'relations') }), null, 'and it may be asked');
  const withAdult = await getLine(1, { adult: () => true });
  assert.ok(withAdult.stops.some(s => s.id === 4), 'the 18+ side story shows only with 18+ on');
});

test('getLine: a sequel movie without a list count keeps its place on Express, and one with a measured few loses it', async () => {
  let id = 100; // new ids each time, as gql() keeps answers
  const svc = async (series, movie) => {
    const tv = ++id, film = ++id;
    const db = new Map([[tv, show(tv, 'TV', 2010, { SEQUEL: [film] }, { popularity: series })], [film, show(film, 'MOVIE', 2012, { PREQUEL: [tv] }, { popularity: movie })]]);
    answer = ({ variables }) => ({ Page: { media: variables.ids.map(id => db.get(id)).filter(Boolean) } });
    const line = await getLine(tv);
    return line.stops.find(s => s.id === film).svc;
  };
  assert.deepEqual(await svc(1000, null), { level: 'express' }, 'the movie\'s count unknown');
  assert.deepEqual(await svc(null, 80), { level: 'express' }, 'the series\' count unknown');
  assert.deepEqual(await svc(1000, 750), { level: 'express' });
  assert.deepEqual(await svc(1000, 80), { level: 'local', why: 'few lists vs main show: 8%' });
  assert.deepEqual(await svc(1000, 0), { level: 'local', why: 'few lists vs main show: <1%' });
});
