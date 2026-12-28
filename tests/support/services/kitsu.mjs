// Kitsu's episode lists: every show of the world has one, under its AniList ID.
import { MissingFixture } from '../guard.mjs';

const TYPE = { 'Content-Type': 'application/vnd.api+json' };
export function answer(world, { method, url }) {
  const q = url.searchParams, path = url.pathname.replace('/api/edge', '');
  if (method === 'GET' && path === '/mappings') {
    const id = +q.get('filter[externalId]'), show = q.get('filter[externalSite]') === 'anilist/anime' ? world.shows.get(id) : [...world.shows.values()].find(m => m.idMal === id);
    return { headers: TYPE, body: JSON.stringify({ data: [], ...(show && { included: [{ id: String(show.id), type: 'anime' }] }) }) };
  }
  const m = path.match(/^\/anime\/(\d+)\/episodes$/), show = m && world.shows.get(+m[1]);
  if (method !== 'GET' || !show) throw new MissingFixture(`Kitsu ${method} ${path}`);
  const from = +q.get('page[offset]'), count = show.episodes ?? 10, first = Date.UTC(show.startDate.year, show.startDate.month - 1, show.startDate.day);
  const data = Array.from({ length: Math.max(0, Math.min(+q.get('page[limit]'), count - from)) }, (_, i) => {
    const n = from + i + 1;
    return { id: `${show.id}${n}`, type: 'episodes', attributes: {
      number: n, canonicalTitle: `Stop number ${n}`, titles: { en_us: `Stop number ${n}` }, airdate: new Date(first + (n - 1) * 7 * 864e5).toISOString().slice(0, 10), length: show.duration,
      thumbnail: { original: `https://media.kitsu.app/episodes/thumbnails/test-${show.id}-${n}.png` }, description: `Invented summary ${n}: the lantern flickers and the train leaves on time.`,
    } };
  });
  return { headers: TYPE, body: JSON.stringify({ data, meta: { count } }) };
}
