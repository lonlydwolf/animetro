// A show for the anime page (backend/anime): its details and its streaming links. AniList is a stand-in fetch, so
// this goes through the real gql().
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getAnime, streamingEpisodes } from '../../../web/js/backend/anime/index.js';

const asked = [];
let reply = {};
globalThis.fetch = async (_, opts) => {
  asked.push(JSON.parse(opts.body));
  return new Response(JSON.stringify({ data: reply }), { headers: { 'X-RateLimit-Remaining': '80' } });
};

test('getAnime asks for that show, as an anime, with what the page draws, and gives back the show', async () => {
  reply = { Media: { id: 21, title: { romaji: 'One Piece' }, recommendations: { nodes: [] } } };
  const m = await getAnime(21);
  assert.equal(m.title.romaji, 'One Piece');
  const q = asked.at(-1);
  assert.deepEqual(q.variables, { id: 21 });
  assert.match(q.query, /Media\(id:\$id,type:ANIME\)/);
  for (const field of ['nextAiringEpisode{episode airingAt}', 'airingSchedule(notYetAired:true', 'characters(', 'recommendations(', 'relations{', 'idMal']) {
    assert.ok(q.query.includes(field), field);
  }
});

test('streaming links: the list AniList has, or an empty one when it has none', async () => {
  reply = { Media: { streamingEpisodes: [{ title: 'Episode 1', url: 'https://example.com/1', site: 'Crunchyroll' }] } };
  assert.deepEqual((await streamingEpisodes(5)).map(e => e.title), ['Episode 1']);
  assert.deepEqual(asked.at(-1).variables, { id: 5 });
  reply = { Media: { streamingEpisodes: null } };
  assert.deepEqual(await streamingEpisodes(6), []);
});
