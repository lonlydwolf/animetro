import { test } from 'node:test';
import assert from 'node:assert/strict';
import { franchises, districts, ride } from '../../../web/js/backend/map/lines.js';
import { snake } from '../../../web/js/frontend/map/draw.js';

const md = (id, year, rel = {}, extra = {}) => ({ id, type: 'ANIME', format: 'TV', status: 'FINISHED', popularity: id, startDate: { year },
  studios: { nodes: [{ name: 'Studio A', isAnimationStudio: true }] }, title: { romaji: 'S' + id },
  relations: { edges: Object.entries(rel).flatMap(([t, ids]) => ids.map(n => ({ relationType: t, node: { id: n, type: 'ANIME', format: 'TV', status: n === 99 ? 'NOT_YET_RELEASED' : 'FINISHED', startDate: { year: 2030 }, title: { romaji: 'S' + n } } }))) }, ...extra });
const lines = franchises([
  { status: 'COMPLETED', progress: 12, media: md(1, 2010, { SEQUEL: [2] }) },
  { status: 'CURRENT', progress: 3, media: md(2, 2012, { PREQUEL: [1], SEQUEL: [3] }) },  // 3 isn't on the list: an unridden stop
  { status: 'PLANNING', progress: 0, media: md(4, 2015, { SPIN_OFF: [1] }) },            // planning only, and spin-offs don't join lines
  { status: 'COMPLETED', progress: 1, media: md(5, 2020, { SEQUEL: [99] }, { studios: { nodes: [{ name: 'Aniplex', isAnimationStudio: false }, { name: 'Studio A', isAnimationStudio: true }] } }) },
]);

test('only franchises you have ridden become lines, with unridden next stops included', () => {
  assert.equal(lines.length, 2);
  assert.deepEqual(lines[0].stations.map(s => [s.id, s.state]), [[1, 'done'], [2, 'here'], [3, 'unridden']]);
  assert.ok(lines[0].riding && !lines[0].complete);
});

test('an unreleased stop does not count against riding a line end to end', () => {
  assert.deepEqual(lines[1].stations.map(s => s.state), ['done', 'soon']);
  assert.ok(lines[1].complete);
});

test('lines from one animation studio (not a producer) form a district', () => {
  assert.equal(districts(lines)[0].name, 'Studio A');
});

test('long lines snake: left to right, U-turn, right to left', () => {
  const sn = snake(10, 300, { gap: 64, pad: 34 });
  assert.equal(sn.per, 4);
  assert.deepEqual(sn.pts.slice(3, 6).map(p => [p.x, p.row]), [[226, 0], [226, 1], [162, 1]]);
  assert.equal(sn.pts.at(-1).row, 2);
});

test('stations get Express/Rapid/Local, and a service view recounts the line', () => {
  const big = (id, extra) => ({ ...md(id, 2015, {}, extra), popularity: { 10: 100000, 11: 2000, 12: 40000 }[id] });
  const [l] = franchises([
    { status: 'COMPLETED', progress: 12, media: { ...big(10), relations: { edges: [
      { relationType: 'SIDE_STORY', node: { id: 11, type: 'ANIME', format: 'OVA', status: 'FINISHED', popularity: 2000, startDate: { year: 2016 }, title: { romaji: 'OVA' } } },
      { relationType: 'SIDE_STORY', node: { id: 12, type: 'ANIME', format: 'MOVIE', status: 'FINISHED', popularity: 40000, startDate: { year: 2017 }, title: { romaji: 'Movie' } } }] } } },
  ], new Date(2026, 0, 1));
  assert.deepEqual(l.stations.map(s => [s.id, s.svc]), [[10, 'express'], [11, 'local'], [12, 'rapid']]);
  assert.ok(!l.complete);
  const ex = ride(l, 'express');
  assert.deepEqual([ex.total, ex.done, ex.complete], [1, 1, true]);
  assert.equal(ride(l, 'rapid').total, 2);
  assert.equal(ride(l, 'local'), l);
});

test('a sequel movie stays on Express and Rapid when a list count is missing, and leaves them only on a measured few', () => {
  const film = (popularity) => ({ id: 21, type: 'ANIME', format: 'MOVIE', status: 'FINISHED', popularity, startDate: { year: 2014 }, title: { romaji: 'Movie' } });
  const line = (series, movie) => franchises([{ status: 'COMPLETED', progress: 12,
    media: { ...md(20, 2012), popularity: series, relations: { edges: [{ relationType: 'SEQUEL', node: film(movie) }] } } }], new Date(2026, 0, 1))[0];
  const on = (l) => ['express', 'rapid', 'local'].map(svc => ride(l, svc).stations.map(s => s.id));
  for (const [series, movie] of [[1000, undefined], [1000, null], [undefined, 80], [null, 80], [0, 80]]) {
    assert.deepEqual(on(line(series, movie)), [[20, 21], [20, 21], [20, 21]], `series ${series}, movie ${movie}`);
  }
  assert.deepEqual(on(line(1000, 0)), [[20], [20], [20, 21]], 'measured zero');
  assert.deepEqual(on(line(1000, 80)), [[20], [20], [20, 21]]);
  assert.deepEqual(on(line(1000, 750)), [[20, 21], [20, 21], [20, 21]]);
});

test('a station rides the service the line page gives it: a chained summary, a later film version, an extra on 15%', () => {
  const node = (id, format, popularity, month) => ({ id, type: 'ANIME', format, status: 'FINISHED', duration: 90, popularity, startDate: { year: 2012, month }, title: { romaji: 'S' + id }, tags: [] });
  const edges = [['SEQUEL', node(31, 'MOVIE', 15000, 3)], ['SUMMARY', node(31, 'MOVIE', 15000, 3)], ['SEQUEL', node(32, 'MOVIE', 16000, 10)], ['ALTERNATIVE', node(32, 'MOVIE', 16000, 10)],
    ['SEQUEL', node(33, 'SPECIAL', 20000, 11)], ['SEQUEL', node(34, 'MOVIE', 40000, 12)], ['SIDE_STORY', node(35, 'OVA', 20000, 12)]];
  const series = { ...md(30, 2011), popularity: 100000, relations: { edges: edges.map(([relationType, n]) => ({ relationType, node: n })) } };
  const [l] = franchises([{ status: 'COMPLETED', progress: 12, media: series }], new Date(2026, 0, 1));
  assert.deepEqual(l.stations.map(s => [s.id, s.role, s.svc]), [
    [30, 'main', 'express'],
    [31, 'recap', 'local'], // AniList lists it as a summary, though it chains it as a sequel
    [32, 'main', 'local'], // another version of the series, a year later: a film version of it
    [33, 'main', 'express'], // a TV special on the chain on 20%, no short or chibi one: the story itself
    [34, 'main', 'express'],
    [35, 'side', 'rapid'], // an extra on 20% as many lists rides the Rapid
  ]);
  assert.deepEqual(ride(l, 'express').stations.map(s => s.id), [30, 33, 34]);
});

test('tags decide a chibi extra and a finale special as on the line page; without them (AniList left them out) both ride by their count', () => {
  const node = (id, format, popularity, tags) => ({ id, type: 'ANIME', format, status: 'FINISHED', duration: 24, popularity, startDate: { year: 2012, month: id - 40 }, title: { romaji: 'S' + id }, tags });
  const grade = tags => {
    const edges = [['SEQUEL', node(41, 'SPECIAL', 20000, tags([]))], ['SIDE_STORY', node(42, 'OVA', 22000, tags([{ name: 'Chibi' }]))], ['SEQUEL', node(43, 'SPECIAL', 20000, tags([{ name: 'Chibi' }]))]];
    const series = { ...md(40, 2011), popularity: 100000, tags: tags([]), relations: { edges: edges.map(([relationType, n]) => ({ relationType, node: n })) } };
    return franchises([{ status: 'COMPLETED', progress: 12, media: series }], new Date(2026, 0, 1))[0].stations.map(s => [s.id, s.role, s.svc]);
  };
  assert.deepEqual(grade(t => t), [
    [40, 'main', 'express'],
    [41, 'main', 'express'], // a finale special on 20%
    [42, 'side', 'local'], // a chibi extra, however many lists it is on
    [43, 'side', 'local'], // a chibi special on the chain stays an extra
  ]);
  for (const missing of [undefined, null]) {
    assert.deepEqual(grade(() => missing), [[40, 'main', 'express'], [41, 'side', 'rapid'], [42, 'side', 'rapid'], [43, 'side', 'rapid']], `tags: ${missing}`);
  }
});

test('rewind shows the network as it stood at the end of a year', async () => {
  const { rewind, firstYear } = await import('../../../web/js/backend/map/lines.js');
  const st = (id, year, extra) => ({ status: 'COMPLETED', progress: 12, ...extra, media: md(id, year, extra.rel || {}) });
  const ls = franchises([
    st(1, 2010, { completedAt: { year: 2018, month: 3 }, startedAt: { year: 2018 }, rel: { SEQUEL: [2] } }),
    st(2, 2012, { completedAt: { year: 2021 }, startedAt: { year: 2020 }, rel: { PREQUEL: [1], SEQUEL: [3] } }),
    st(3, 2022, { status: 'CURRENT', progress: 3, startedAt: { year: 2024 }, rel: { PREQUEL: [2] } }),
    st(10, 2015, { completedAt: { year: 2023 } }),
    st(20, 2005, { completedAt: null }), // finished, but no date at all: the siding
    st(30, 2001, { completedAt: null, updatedAt: Date.UTC(2019, 5, 1) / 1000 }), // no finish date: when it was last changed
  ]);
  assert.equal(firstYear(ls), 2018);
  const at = y => rewind(ls, y);
  assert.deepEqual(at(2017).lines.length, 0, 'nothing boarded yet');
  assert.deepEqual(at(2020).lines.find(l => l.total === 3).stations.map(s => s.state), ['done', 'here', 'soon'], '2020: on season 2, season 3 not out');
  assert.deepEqual(at(2024).lines.find(l => l.total === 3).stations.map(s => s.state), ['done', 'done', 'here']);
  assert.equal(at(2024).lines.length, 3, 'the 2023 line and the 2019 estimate have joined; the undated one waits');
  assert.equal(at(2024).siding, 1);
  assert.equal(at(2024).approx, 1);
  assert.equal(at(2018).lines.length, 1, 'the estimate only appears from 2019');
  assert.equal(at(2018).siding, 1, 'the siding count doesn\'t depend on the year');
});

test('rewind starts at the earliest start or finish, and undated announced sequels stay under construction', async () => {
  const { rewind, firstYear } = await import('../../../web/js/backend/map/lines.js');
  const ls = franchises([
    { status: 'COMPLETED', progress: 12, startedAt: { year: 2015 }, completedAt: { year: 2020 }, media: md(1, 2014, { SEQUEL: [99] }) },
  ]);
  assert.equal(firstYear(ls), 2015);
  assert.deepEqual(rewind(ls, 2015).lines[0].stations.map(s => s.state), ['here', 'soon']);
  ls[0].stations[1].startDate = {}; // announced, no year yet
  assert.deepEqual(rewind(ls, 2021).lines[0].stations.map(s => s.state), ['done', 'soon']);
  assert.ok(rewind(ls, 2021).lines[0].complete, 'still end to end, as it is at Now');
});

test('firstYear falls back to when an entry was last changed when it has no start or finish year', async () => {
  const { firstYear } = await import('../../../web/js/backend/map/lines.js');
  const at = y => Date.UTC(y, 5, 15) / 1000; // mid-year, so the local-time year is the same in every time zone
  const done = (id, extra) => ({ status: 'COMPLETED', progress: 12, ...extra, media: md(id, 2000 + id) });
  // every date missing except updatedAt: the slider still gets a start year
  assert.equal(firstYear(franchises([done(1, { updatedAt: at(2020) }), done(2, { startedAt: {}, completedAt: { year: null }, updatedAt: at(2017) })])), 2017);
  // mixed: an undated entry changed earlier than every dated one pulls the start back
  assert.equal(firstYear(franchises([done(1, { startedAt: { year: 2019 } }), done(2, { completedAt: { year: 2021 } }), done(3, { updatedAt: at(2016) })])), 2016);
  // mixed: a real start/finish year wins over a later updatedAt on the same entry, and over later undated entries
  assert.equal(firstYear(franchises([done(1, { completedAt: { year: 2014 }, updatedAt: at(2022) }), done(2, { updatedAt: at(2018) })])), 2014);
  // nothing dated at all: no slider
  assert.equal(firstYear(franchises([done(1, {}), done(2, { startedAt: null, completedAt: null })])), null);
});

test('runs without the browser stand-ins', () => {
  for (const name of ['location', 'document', 'window']) assert.equal(name in globalThis, false, name);
});
