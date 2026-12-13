// The fixtures act like the services where it matters to the app: saving, limits, errors, and going wrong on request.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../support/world.mjs';
import { MissingFixture } from '../support/guard.mjs';
import { ID } from '../support/catalog.mjs';

const ask = async (world, query, { as, variables } = {}) => {
  const r = await world.handle({ service: 'anilist', method: 'POST', url: new URL('https://graphql.anilist.co/'), headers: as ? { authorization: `Bearer ${world.accounts[as].token}` } : {}, body: JSON.stringify({ query, variables }) });
  return { status: r.status, offline: r.offline, headers: r.headers, ...(r.body && JSON.parse(r.body)) };
};

test('every world is the same, and changing one leaves the next alone', async () => {
  const a = new World();
  await ask(a, `mutation { SaveMediaListEntry(mediaId: ${ID.harbor}, progress: 9) { id } }`, { as: 'rider' });
  const q = `{ Page { mediaList(userId: 101, mediaId_in: [${ID.harbor}]) { progress updatedAt media { title { english } } } } }`;
  const [b, c] = await Promise.all([ask(new World(), q), ask(new World(), q)]);
  assert.deepEqual(b.data, c.data);
  assert.equal(b.data.Page.mediaList[0].progress, 4);
  assert.equal((await ask(a, q)).data.Page.mediaList[0].progress, 9);
});
test('a save goes to the account the token belongs to, and to nobody without one', async () => {
  const w = new World(), save = 'mutation { SaveMediaListEntry(mediaId: 9201, status: COMPLETED) { status progress } }';
  assert.equal((await ask(w, save)).status, 401);
  assert.deepEqual((await ask(w, save, { as: 'other' })).data.SaveMediaListEntry, { status: 'COMPLETED', progress: 12 });
  assert.equal(w.accounts.rider.entries.get(ID.harbor).status, 'CURRENT');
  assert.deepEqual(w.writes, [{ account: 'other_rider', mediaId: 9201, status: 'COMPLETED' }]);
  w.expired.add(w.accounts.other.token);
  assert.match((await ask(w, save, { as: 'other' })).errors[0].message, /Invalid token/);
});
test('AniList gives at most 50 a page, and says when there is more', async () => {
  const { data } = await ask(new World(), '{ Page(perPage: 500) { media(type: ANIME) { id } pageInfo { hasNextPage perPage total } } }');
  assert.equal(data.Page.media.length, 50);
  assert.deepEqual({ ...data.Page.pageInfo, total: 0 }, { hasNextPage: true, perPage: 50, total: 0 });
});
test('a question outside the schema is a missing fixture, not an empty answer', async () => {
  for (const q of ['{ Viewer { email } }', '{ Media(id: 1, chapters: 3) { id } }', '{ Media(id: ', 'mutation { DeleteMediaListEntry(id: 1) { deleted } }']) await assert.rejects(ask(new World(), q), MissingFixture, q);
});
test('scenarios: offline, errors for some requests only, a number of times, and answers held back', async () => {
  const w = new World(), q = '{ Media(id: 9101) { id } }';
  const back = w.offline('anilist');
  assert.equal((await ask(w, q)).offline, true);
  back();
  w.rateLimit('anilist', { times: 2, match: r => r.fields.includes('Media') });
  assert.equal((await ask(w, '{ GenreCollection }')).status, 200);
  assert.deepEqual([(await ask(w, q)).status, (await ask(w, q)).status, (await ask(w, q)).status], [429, 429, 200]);
  const held = w.hold('anilist', { times: 1 }), order = [];
  const first = ask(w, q).then(() => order.push('held'));
  await held.arrived();
  await ask(w, q).then(() => order.push('not held'));
  held.release();
  await first;
  assert.deepEqual(order, ['not held', 'held']);
});
test('ending a world lets go of what it holds', async () => {
  const w = new World();
  w.hold('anilist');
  const waiting = ask(w, '{ GenreCollection }');
  await new Promise(r => { setTimeout(r, 5); });
  w.end();
  assert.equal((await waiting).status, 200);
});
test('AnimeThemes sends the fields that were asked for, and refuses a query it would', async () => {
  const ask = async query => JSON.parse((await new World().handle({ service: 'animethemes', method: 'POST', url: new URL('https://graphql.animethemes.moe/'), headers: {}, body: JSON.stringify({ query, variables: { id: [ID.lantern] } }) })).body).data.findAnimeByExternalSite;
  const find = fields => `query($id: [Int!]) { findAnimeByExternalSite(site: ANILIST, id: $id) { ${fields} } }`;
  assert.deepEqual(await ask(find('animethemes(type: OP) { slug }')), [{ animethemes: [{ slug: 'OP1' }] }]);
  assert.equal((await ask(find('animethemes { type }')))[0].animethemes.length, 2);
  for (const bad of [find('notARealField'), find('animethemes'), '{ findAnimeByExternalSite(site: ANILIST, id: ["x"]) { slug } }']) await assert.rejects(ask(bad), MissingFixture, bad);
});
