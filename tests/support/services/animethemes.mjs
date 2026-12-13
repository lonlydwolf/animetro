// AnimeThemes: every show of the world has an opening and an ending, whose files are silent (see assets.mjs). Queries are
// run against the schema in animethemes.graphql, so one that asks for a field the fixtures don't know is refused.
import { readFileSync } from 'node:fs';
import { buildSchema, execute, parse, validate } from 'graphql';
import { MissingFixture } from '../guard.mjs';

export const schema = buildSchema(readFileSync(new URL('animethemes.graphql', import.meta.url), 'utf8'));

const theme = (show, type, title) => ({
  type, sequence: 1, slug: `${type}1`, group: null, song: { title: { romaji: title, native: null }, performances: [{ as: null, alias: null, artist: { name: { main: 'The Test Platforms' } } }] },
  animethemeentries: [{ version: 1, episodes: '1-12', videos: { nodes: [{ link: `https://v.animethemes.moe/test-${show.id}-${type}1.webm`, resolution: 720, size: 9000, audio: { link: `https://a.animethemes.moe/test-${show.id}-${type}1.ogg`, mimetype: 'audio/ogg', size: 9000 } }] } }],
});
const anime = show => ({
  slug: `test-${show.id}`, siteUrl: `https://animethemes.moe/anime/test-${show.id}`,
  animethemes: ({ type }) => [theme(show, 'OP', `Departure Song ${show.id}`), theme(show, 'ED', `Last Train Home ${show.id}`)].filter(t => !type || t.type === type),
});

export async function answer(world, { method, url, body }) {
  if (method !== 'POST' || url.pathname !== '/') throw new MissingFixture(`AnimeThemes ${method} ${url.pathname}`);
  let result;
  try {
    const { query, variables } = JSON.parse(body), document = parse(query), errors = validate(schema, document);
    result = errors.length ? { errors } : await execute({ schema, document, variableValues: variables, rootValue: { findAnimeByExternalSite: ({ id }) => id.map(i => world.shows.get(i)).filter(Boolean).map(anime) } });
  } catch (e) { result = { errors: [e] }; }
  if (result.errors?.length) throw new MissingFixture(`AnimeThemes query outside tests/support/services/animethemes.graphql: ${result.errors.map(e => e.message).join(' ')}`);
  return { headers: { 'Content-Type': 'application/json', 'X-RateLimit-Remaining': '80' }, body: JSON.stringify({ data: result.data }) };
}
