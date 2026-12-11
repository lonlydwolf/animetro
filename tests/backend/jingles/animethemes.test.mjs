import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jinglesOn, setJingles, onJinglesChange, findThemes, JinglesOff, quizShows } from '../../../web/js/backend/jingles/index.js';
import { FRIEREN } from './frieren.mjs';

test('with Opening jingles off nothing is sent to AnimeThemes', async () => {
  let calls = 0;
  const spy = async () => { calls++; return new Response('{}'); };
  setJingles(false);
  assert.equal(jinglesOn(), false, 'off by default');
  assert.equal(localStorage.getItem('animetro.jingles'), null, 'nothing stored while off');
  await assert.rejects(findThemes(154587, { fetch: spy }), JinglesOff);
  await assert.rejects(findThemes(154587, { fetch: spy, on: false }), JinglesOff);
  assert.equal(calls, 0);
  setJingles(true);
  assert.equal(localStorage.getItem('animetro.jingles'), '1');
  setJingles(false);
  assert.equal(localStorage.getItem('animetro.jingles'), null);
});

test('switching it in another tab reaches open pages, so they can stop', () => {
  const heard = [];
  const stop = onJinglesChange(on => heard.push(on));
  const fromTab = (key, storageArea = localStorage) => dispatchEvent(Object.assign(new Event('storage'), { key, storageArea }));
  setJingles(true); // as the other tab writes it; the browser then tells every other tab
  fromTab('animetro.jingles');
  setJingles(false);
  fromTab('animetro.jingles');
  fromTab('animetro.mode'); // other settings don't count
  fromTab('animetro.jingles', sessionStorage); // nor this tab's own session storage
  location.reload = () => {}; // backend/account reloads a page whose storage was cleared; there's no page to reload here
  fromTab(null); // all of the site's storage cleared: off
  delete location.reload;
  assert.deepEqual(heard, [true, false, false]);
  stop();
  fromTab('animetro.jingles');
  assert.equal(heard.length, 3, 'stops listening');
});

test('with it on, one lookup per show, by AniList ID, without cookies; a miss is null', async () => {
  const sent = [];
  const fake = answer => async (url, opts) => {
    sent.push({ url, opts, body: JSON.parse(opts.body) });
    return new Response(JSON.stringify({ data: { findAnimeByExternalSite: answer } }), { status: 200 });
  };
  const hit = await findThemes(154587, { on: true, fetch: fake([FRIEREN]) });
  assert.equal(hit.siteUrl, FRIEREN.siteUrl);
  assert.equal(hit.themes.length, 4);
  assert.equal(sent[0].url, 'https://graphql.animethemes.moe/');
  assert.equal(sent[0].opts.credentials, 'omit');
  assert.deepEqual(sent[0].body.variables, { id: [154587] });
  assert.match(sent[0].body.query, /findAnimeByExternalSite\(site: ANILIST/);
  await findThemes(154587, { on: true, fetch: fake([]) });
  assert.equal(sent.length, 1, 'asked once per page');
  // openings only, for the quiz: its own question
  await findThemes(154587, { on: true, type: 'OP', fetch: fake([FRIEREN]) });
  assert.match(sent[1].body.query, /animethemes\(type: OP\)/);
  assert.equal(await findThemes(424242, { on: true, fetch: fake([]) }), null, 'not on AnimeThemes');
  assert.equal(await findThemes(0, { on: true, fetch: fake([]) }), null, 'no id, no request');
  assert.equal(sent.length, 3);
});

test('network failures and refusals reject with a message, and a failed lookup is asked again', async () => {
  let n = 0;
  const down = async () => { n++; throw new TypeError('Failed to fetch'); };
  await assert.rejects(findThemes(7, { on: true, fetch: down }), /Couldn't reach AnimeThemes/);
  await assert.rejects(findThemes(7, { on: true, fetch: down }), /Couldn't reach AnimeThemes/);
  assert.equal(n, 2);
  const broken = async () => new Response('oops', { status: 500 });
  await assert.rejects(findThemes(8, { on: true, fetch: broken }), /answered 500/);
  const refused = async () => { n++; return new Response('', { status: 429 }); };
  await assert.rejects(findThemes(9, { on: true, fetch: refused }), /short break/);
  const before = n;
  await assert.rejects(findThemes(10, { on: true, fetch: refused }), /short break/);
  assert.equal(n, before, 'after a refusal nothing is sent for a while');
});

test("the quiz's shows: asked of AniList without Planning, 18+ only with 18+ on", async () => {
  const asked = [], media = (id, isAdult = false) => ({ id, isAdult, title: { english: `Show ${id}` }, coverImage: {} });
  globalThis.fetch = async (_, opts) => {
    asked.push(JSON.parse(opts.body));
    return new Response(JSON.stringify({ data: { MediaListCollection: { lists: [{ entries: [{ status: 'COMPLETED', media: media(1) }, { status: 'CURRENT', media: media(2, true) }] }] } } }), { headers: { 'X-RateLimit-Remaining': '80' } });
  };
  assert.deepEqual((await quizShows(7, { adult: () => false })).map(s => s.id), [1]);
  assert.deepEqual((await quizShows(7, { adult: () => true })).map(s => s.id), [1, 2]);
  assert.deepEqual(asked[0].variables, { u: 7 });
  assert.match(asked[0].query, /status_not:PLANNING/);
});
