// My pass's data through the profile feature's public entry, with AniList stood in for by a fake fetch.
// Signed out, a username (read only) and a login token each keep the answer My pass drew from before.
import '../../setup.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { getProfile, pickPlanned, TIERS } from '../../../web/js/backend/profile/index.js';
import { logout } from '../../../web/js/backend/account/index.js';

const rider = { id: 7, name: 'Rider', avatar: { large: '' }, bannerImage: null, siteUrl: '', options: { profileColor: 'blue' } };
const stats = {
  count: 3, episodesWatched: 40, minutesWatched: 960, meanScore: 80,
  statuses: [{ status: 'COMPLETED', count: 2 }, { status: 'PLANNING', count: 5 }], genres: [{ genre: 'Drama', count: 3 }],
};
const current = [
  { progress: 2, media: { id: 1, episodes: 12, isAdult: false, title: { english: 'Shown' }, coverImage: {}, nextAiringEpisode: null } },
  { progress: 1, media: { id: 2, episodes: 6, isAdult: true, title: { english: '18+' }, coverImage: {}, nextAiringEpisode: null } },
];
const createdAt = Date.UTC(2019, 5, 15) / 1000;

// A fake AniList: answers each query by what it asks for, and remembers what was asked.
let asked;
function anilist(answers) {
  asked = [];
  globalThis.fetch = async (_, opts) => {
    const { query, variables } = JSON.parse(opts.body);
    asked.push({ query, variables, auth: opts.headers.Authorization });
    const [, body] = answers.find(([match]) => match.test(query)) ?? [null, { data: null, errors: [{ message: 'unexpected query', status: 400 }] }];
    if (body instanceof Error) throw body;
    return new Response(JSON.stringify(body), { status: body.errors?.[0]?.status ?? 200 });
  };
}
const passData = { data: { User: { createdAt, statistics: { anime: stats } }, current: { mediaList: current } } };

beforeEach(() => { logout(); for (const k of ['animetro.token', 'animetro.user', 'animetro.adult']) localStorage.removeItem(k); });

test('signed out: nothing to show but the way in, and AniList is not asked', async () => {
  anilist([]);
  assert.deepEqual(await getProfile(), { kind: 'signed-out' });
  assert.equal(asked.length, 0);
});

test('a username: a read-only rider with their statistics, rank and Watching list', async () => {
  localStorage.setItem('animetro.user', 'Rider');
  anilist([[/User\(name:/, { data: { User: rider } }], [/statistics/, passData]]);
  const r = await getProfile();
  assert.equal(r.kind, 'rider');
  const p = r.profile;
  assert.equal(p.rider.name, 'Rider');
  assert.equal(p.rider.canWrite, false, 'read only');
  assert.equal(p.since, new Date(createdAt * 1000).getFullYear());
  assert.equal(p.planned, 5);
  assert.deepEqual(p.stats, stats);
  // 960 minutes = 48 points, 2 completed = 40, one genre with 3+ titles = 25, the First ride stamp = 75
  assert.equal(p.rank.points, 48 + 40 + 25 + 75);
  assert.equal(p.rank.tier.name, TIERS[0].name);
  assert.deepEqual(p.current, current, '18+ entries come along; the screen decides whether to show them');
  assert.equal(asked.at(-1).variables.u, 7, 'statistics are asked for this rider');
});

test('a login token: the rider can write, and the statistics are asked for with the token', async () => {
  localStorage.setItem('animetro.token', 'tok');
  anilist([[/Viewer/, { data: { Viewer: rider } }], [/statistics/, passData]]);
  const r = await getProfile();
  assert.equal(r.kind, 'rider');
  assert.equal(r.profile.rider.canWrite, true);
  assert.equal(asked.at(-1).auth, 'Bearer tok');
});

test('a saved username AniList no longer knows is an answer the screen can act on, and is not forgotten here', async () => {
  localStorage.setItem('animetro.user', 'gone');
  anilist([[/User\(name:/, { data: { User: null }, errors: [{ message: 'Not Found.', status: 404 }] }]]);
  assert.deepEqual(await getProfile(), { kind: 'unknown-user', username: 'gone', message: 'No AniList user called "gone".' });
  assert.equal(localStorage.getItem('animetro.user'), 'gone', 'My pass logs out itself, as before');
});

test('offline rejects, so My pass shows the error with Try again and Disconnect', async () => {
  localStorage.setItem('animetro.token', 'tok');
  anilist([[/Viewer/, new TypeError('Failed to fetch')]]);
  await assert.rejects(getProfile(), /Couldn't reach AniList/);
});

// ---- tonight's pick ----------------------------------------------------------
const show = (id, isAdult = false) => ({ media: { id, isAdult, title: { english: `Show ${id}` } } });
const planning = list => [[/status:PLANNING/, { data: { Page: { mediaList: list } } }]];

test('the pick comes from the Planning list, never an 18+ show while 18+ is off', async () => {
  anilist(planning([show(1, true), show(2)]));
  for (let i = 0; i < 10; i++) assert.equal((await pickPlanned(70, 2, { adult: () => false })).id, 2);
  anilist(planning([show(1, true)]));
  assert.equal((await pickPlanned(71, 1, { adult: () => true })).id, 1, '18+ can be picked once switched on');
});

test('an empty Planning list, or one that is all hidden 18+, says so', async () => {
  anilist(planning([]));
  await assert.rejects(pickPlanned(72, 0, { adult: () => false }), /Your Planning list is empty/);
  anilist(planning([show(1, true)]));
  await assert.rejects(pickPlanned(73, 1, { adult: () => false }), /Everything left on your Planning list is 18\+/);
});

test('a long Planning list is read at most 8 pages deep, in random order', async () => {
  anilist(planning([]));
  await assert.rejects(pickPlanned(74, 1000, { adult: () => false }), /empty/);
  const pages = asked.map(a => a.variables.p);
  assert.equal(pages.length, 8);
  assert.equal(new Set(pages).size, 8);
  assert.ok(pages.every(p => p >= 1 && p <= 20));
});
