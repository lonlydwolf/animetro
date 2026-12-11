// 18+ switched off in another tab while this page waits for AniList: the answer is filtered by the setting as it is
// when it arrives, on the screens themselves. tests/backend/adult-setting.test.mjs covers every operation.
import { supported, $, settle, deferred } from '../../paging-dom.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const answers = [];
globalThis.__me = null;
globalThis.__listStatus = async () => new Map();
globalThis.__gql = () => { const a = deferred(); answers.push(a); return a.p; };
globalThis.setInterval = () => 0; // the departures board's clock would keep the test process alive
document.querySelectorAll = () => [];
const skip = !supported && 'needs module.registerHooks';
const switchOff = () => localStorage.removeItem('animetro.adult');

test('departures', { skip }, async () => {
  localStorage.setItem('animetro.adult', '1');
  await import('../../../web/js/frontend/episodes/departures.js');
  switchOff();
  const airing = (id, name, isAdult) => ({ episode: 1, airingAt: Date.now() / 1000 + 3600, media: { id, isAdult, popularity: 9999, episodes: 12, title: { english: name }, coverImage: {} } });
  answers.at(-1).resolve({ p1: { airingSchedules: [airing(1, 'Plain show', false), airing(2, 'Late show', true)] }, p2: { airingSchedules: [] } });
  await settle();
  assert.match($('#rows').innerHTML, /Plain show/);
  assert.doesNotMatch($('#rows').innerHTML, /Late show/);
});

test('explore, with 18+ choices in the address', { skip }, async () => {
  localStorage.setItem('animetro.adult', '1');
  location.search = '?genres=Hentai&ticket=adult';
  await import('../../../web/js/frontend/discovery/explore.js');
  switchOff();
  answers.at(-1).resolve({ GenreCollection: ['Action', 'Hentai'], MediaTagCollection: [{ name: 'Magic', isAdult: false }, { name: 'Nudity', isAdult: true }] });
  await settle();
  assert.match($('#genres').innerHTML, /Action/);
  assert.doesNotMatch($('#genres').innerHTML, /Hentai/);
  assert.doesNotMatch($('#tag-list').innerHTML, /Nudity/);
  assert.doesNotMatch($('#tickets').innerHTML, /value="adult"/);
});

test("search: the episodes about to air, which are drawn after a second wait for the rider's list", { skip }, async () => {
  localStorage.setItem('animetro.adult', '1');
  const list = deferred();
  globalThis.__listStatus = () => list.p;
  await import('../../../web/js/frontend/discovery/search.js');
  const airing = (id, name, isAdult) => ({ episode: 1, airingAt: Date.now() / 1000 + 3600, media: { id, isAdult, popularity: 9999, episodes: 12, title: { english: name }, coverImage: {} } });
  answers.at(-1).resolve({ trending: { media: [] }, soon: { airingSchedules: [airing(1, 'Plain show', false), airing(2, 'Late show', true)] } });
  await settle(); // AniList has answered; the cards above wait for the list
  switchOff();
  list.resolve(new Map()); await settle();
  assert.match($('#soon').innerHTML, /Plain show/);
  assert.doesNotMatch($('#soon').innerHTML, /Late show/);
});
