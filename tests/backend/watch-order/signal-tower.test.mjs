// The watch-order rules (backend/watch-order/order.ts) on Signal Tower (tests/support/watch-order.mjs), the franchise
// the line page's browser tests use, in plain Node: what each entry is, which train service it rides and why, and the
// two orders. Expected values come from the fixture's table, not from the code under test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crawl, classify, storyOrder, byDate, service, junctions } from '../../../web/js/backend/watch-order/order.js';
import { makeShows, NOW } from '../../support/catalog.mjs';
import { addSignalTower, asAnswer, TOWER } from '../../support/watch-order.mjs';

const shows = makeShows();
addSignalTower(shows);
const NAME = Object.fromEntries(Object.entries(TOWER).map(([k, id]) => [id, k]));
const names = list => list.map(m => NAME[m.id]);
async function line(root) {
  const asked = [];
  const graph = await crawl(root, async ids => { asked.push(...ids); return ids.map(id => asAnswer(shows.get(id))).filter(Boolean); });
  return { ...classify(root, graph), capped: graph.capped, asked };
}

test('Signal Tower: main story, side stories, a recap and two transfers; the music video and the missing entry left out', async () => {
  const { stops, transfers, anchor, capped, asked } = await line(TOWER.tower);
  assert.equal(NAME[anchor.id], 'tower');
  assert.equal(capped, false);
  assert.ok(asked.includes(TOWER.gone), 'the entry AniList never returns was asked for');
  const role = Object.fromEntries([...stops, ...transfers].map(m => [NAME[m.id], m.role]));
  assert.deepEqual(role, {
    tower: 'main', tower2: 'main', zero: 'main', digest: 'main', tower3: 'main',
    nightShift: 'side', staticSpecial: 'side', shorts: 'side', archive: 'side', upcoming: 'side', fresh: 'side',
    recap: 'recap', alt: 'Alternate version', spin: 'Spin-off',
  });
  assert.deepEqual(names(transfers).sort(), ['alt', 'spin']);
});

test('the same line whichever entry it is opened from', async () => {
  const from = await line(TOWER.tower);
  for (const root of [TOWER.nightShift, TOWER.zero, TOWER.recap]) {
    const other = await line(root);
    assert.equal(NAME[other.anchor.id], 'tower', `anchor from ${NAME[root]}`);
    assert.deepEqual(names(other.stops).sort(), names(from.stops).sort(), `stops from ${NAME[root]}`);
  }
});

test('each stop\'s train service and the reason it gives', async () => {
  const { stops, anchor } = await line(TOWER.tower);
  const svc = Object.fromEntries(stops.map(m => [NAME[m.id], service(m, anchor, new Date(NOW))]));
  assert.deepEqual(svc, {
    tower: { level: 'express' }, tower2: { level: 'express' }, zero: { level: 'express' }, tower3: { level: 'express' },
    digest: { level: 'local', why: 'inferred compilation; lists vs main show: 4%' },
    nightShift: { level: 'rapid', why: 'lists vs main show: 40%' },
    upcoming: { level: 'rapid', why: 'not out yet' },
    fresh: { level: 'rapid', why: 'new, too early to judge' },
    staticSpecial: { level: 'local', why: 'lists vs main show: 3%' },
    shorts: { level: 'local', why: '8-minute extra' },
    archive: { level: 'local', why: 'list count unknown' },
    recap: { level: 'local', why: 'recap of earlier episodes' },
  });
});

test('release order and story order differ: the prequel film first, extras after the season they belong to', async () => {
  const { stops } = await line(TOWER.tower);
  assert.deepEqual(names([...stops].sort(byDate)),
    ['tower', 'staticSpecial', 'nightShift', 'recap', 'tower2', 'digest', 'shorts', 'zero', 'archive', 'fresh', 'upcoming', 'tower3']);
  assert.deepEqual(names(storyOrder(stops)),
    ['zero', 'tower', 'staticSpecial', 'recap', 'tower2', 'nightShift', 'digest', 'shorts', 'archive', 'fresh', 'upcoming', 'tower3']);
});

test('junctions: the spin-off moves back to the nearest shown stop before its own, in the order on screen', async () => {
  const { stops, transfers } = await line(TOWER.tower);
  const release = [...stops].sort(byDate), story = storyOrder(stops);
  const at = (shown, order) => Object.fromEntries([...junctions(order.filter(m => shown.includes(NAME[m.id])), order, transfers)]
    .map(([id, list]) => [NAME[id], list.map(j => `${NAME[j.media.id]} ${j.kind}${j.earlier ? ' earlier' : ''}`)]));
  const express = ['tower', 'tower2', 'zero', 'tower3'], rapid = [...express, 'nightShift', 'upcoming', 'fresh'], local = names(stops);
  assert.deepEqual(at(local, release), { tower: ['alt alt earlier'], shorts: ['spin spin'] });
  assert.deepEqual(at(express, release), { tower: ['alt alt earlier'], tower2: ['spin spin'] });
  assert.deepEqual(at(rapid, release), { tower: ['alt alt earlier'], tower2: ['spin spin'] });
  assert.deepEqual(at(express, story), { tower: ['alt alt earlier'], tower2: ['spin spin'] });
  assert.deepEqual(at(rapid, story), { tower: ['alt alt earlier'], nightShift: ['spin spin'] });
});

test('a side story that names its parent only on its own side still comes after it in story order', async () => {
  // Tower Prologue (9816) is an OVA released in October 2017, before anything else on the line. Its own relations say
  // PARENT -> Signal Tower II; Signal Tower II has no SIDE_STORY back to it, so that one-way link is all that puts it
  // after its parent. A line opened from Signal Tower never finds it: only a crawl from the prologue does.
  const own = makeShows(), s = addSignalTower(own);
  const prologue = {
    ...s.staticSpecial, id: 9816, title: { english: 'Tower Prologue', romaji: 'Tower Prologue', native: '試験線 9816' },
    season: 'FALL', seasonYear: 2017, startDate: { year: 2017, month: 10, day: 5 }, endDate: { year: 2017, month: 12, day: 24 },
    relations: [{ relationType: 'PARENT', node: s.tower2 }],
  };
  own.set(prologue.id, prologue);
  assert.ok(!s.tower2.relations.some(r => r.node.id === prologue.id), 'no link back from Signal Tower II');
  const name = id => (id === prologue.id ? 'prologue' : NAME[id]);
  const graph = await crawl(prologue.id, async ids => ids.map(id => asAnswer(own.get(id))).filter(Boolean));
  const { stops, anchor } = classify(prologue.id, graph);
  assert.equal(name(anchor.id), 'tower');
  assert.equal(stops.find(m => m.id === prologue.id).role, 'side');
  assert.deepEqual([...stops].sort(byDate).map(m => name(m.id)),
    ['prologue', 'tower', 'staticSpecial', 'nightShift', 'recap', 'tower2', 'digest', 'shorts', 'zero', 'archive', 'fresh', 'upcoming', 'tower3']);
  assert.deepEqual(storyOrder(stops).map(m => name(m.id)),
    ['zero', 'tower', 'staticSpecial', 'recap', 'tower2', 'prologue', 'nightShift', 'digest', 'shorts', 'archive', 'fresh', 'upcoming', 'tower3']);
});
