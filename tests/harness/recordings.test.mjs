// Real answers as fixtures: cleaned when they come in, refused when they're about somebody, and used only when asked for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { importAnswer, load, save } from '../support/recordings.mjs';
import { World } from '../support/world.mjs';

const anilist = { service: 'anilist', method: 'POST', url: 'https://graphql.anilist.co/' };
const request = (query, variables) => ({ ...anilist, url: new URL(anilist.url), headers: {}, body: JSON.stringify({ query, variables }) });

test('an imported answer is used for its own question, and only in a world that loaded it', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'animetro-rec-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const query = 'query($id: Int) { Media(id: $id) { id title { english } } }';
  save(dir, importAnswer({ ...anilist, query, variables: { id: 9101 }, headers: { 'Content-Type': 'application/json', 'Set-Cookie': 'session=1', Authorization: 'Bearer x' }, body: { data: { Media: { id: 9101, title: { english: 'Recorded' } } } } }));
  const w = new World();
  w.recordings = load(dir);
  const title = async (world, id) => JSON.parse((await world.handle(request(`query($id: Int) {\n  Media(id: $id) { id title { english } }\n}`, { id }))).body).data.Media.title.english;
  assert.equal(await title(w, 9101), 'Recorded');
  assert.notEqual(await title(w, 9102), 'Recorded');
  assert.notEqual(await title(new World(), 9101), 'Recorded');
  assert.doesNotMatch(readFileSync(join(dir, `anilist-${w.recordings[0].key}.json`), 'utf8'), /session|Bearer|cookie/i);
});
test('a recording about a person, or of a write, is refused', () => {
  for (const query of ['{ Page { users { id name } } }', '{ Page { activities(userId: 1) { ... on ListActivity { id } } } }', '{ Viewer { name } }', '{ User(name: "a") { id } }', '{ MediaListCollection(userId: 1) { lists { name } } }', 'mutation { SaveMediaListEntry(mediaId: 1) { id } }']) assert.throws(() => importAnswer({ ...anilist, query, body: {} }), /Not recorded/, query);
  assert.throws(() => importAnswer({ service: 'anilist-site', url: 'https://anilist.co/user/somebody', body: {} }), /Not recorded: anilist-site's answers are somebody's/);
});
test('only addresses known to be public are kept from Kitsu, and only from Kitsu itself', () => {
  const kitsu = url => importAnswer({ service: 'kitsu', url, body: { data: [] } });
  assert.equal(kitsu('https://kitsu.io/api/edge/anime/1/episodes?page[limit]=2').service, 'kitsu');
  for (const url of ['https://kitsu.io/api/edge/users/42', 'https://kitsu.io/api/edge/anime/1/reviews', 'https://kitsu.io/api/edge/mappings?include=item.reviews.user', 'https://kitsu.io/api/edge/library-entries', 'https://elsewhere.example/api/edge/mappings']) assert.throws(() => kitsu(url), /Not recorded/, url);
});
test('a request that carries a secret is refused, not kept with the secret or under a wrong key', () => {
  const query = 'query($id: Int) { Media(id: $id) { id } }', ask = more => importAnswer({ ...anilist, query, variables: { id: 1 }, body: { data: {} }, ...more });
  assert.ok(ask({}));
  for (const more of [{ variables: { id: 1, token: 'abc' } }, { variables: { id: 'Bearer abc.def' } }, { url: 'https://graphql.anilist.co/?access_token=abc' }, { query: '{ Media(id: 1) { id } } # access_token=abc' },
    ...['token=abc', 'code: "abc"', 'api_key: "abc"', 'Authorization: abc', '{"cookie":"a=b"}'].flatMap(s => [{ variables: { id: 1, s } }, { query: `{ Media(id: 1) { id } } # ${s}` }])]) assert.throws(() => ask(more), /carries a token/, JSON.stringify(more));
});
test('a recording whose question was edited is refused', t => {
  const dir = mkdtempSync(join(tmpdir(), 'animetro-rec-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = save(dir, importAnswer({ ...anilist, query: '{ GenreCollection }', body: { data: {} } }));
  writeFileSync(file, readFileSync(file, 'utf8').replace('{ GenreCollection }', '{ __typename }'));
  assert.throws(() => load(dir), /another request than its key/);
});
