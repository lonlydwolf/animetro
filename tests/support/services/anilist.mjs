// AniList's GraphQL API, answered from a world's shows and accounts. Queries are run by GraphQL's own reference
// implementation against the schema in anilist.graphql, so a query the fixtures don't know is refused rather than
// half answered. Saving changes the world's lists and is written down in world.writes.
import { readFileSync } from 'node:fs';
import { buildSchema, execute, GraphQLError, parse, validate } from 'graphql';
import { GENRES, NOW, TAGS } from '../catalog.mjs';
import { MissingFixture } from '../guard.mjs';

export const schema = buildSchema(readFileSync(new URL('anilist.graphql', import.meta.url), 'utf8'));
const sec = NOW / 1000;
const nothing = { year: null, month: null, day: null };
const fuzzy = d => (d.year ? d.year * 10000 + (d.month ?? 0) * 100 + (d.day ?? 0) : 0);

// AniList puts an HTTP-like status on its errors and answers with it.
class ApiError extends GraphQLError {
  constructor(message, status) { super(message); this.status = status; }
}

// Scores are kept in the account's own format, as AniList shows them, and converted when another is asked for.
const TO_100 = { POINT_100: 1, POINT_10_DECIMAL: 10, POINT_10: 10, POINT_5: 20, POINT_3: 33 };
const inFormat = (score, from, to) => {
  if (!to || to === from || !score) return score;
  const v = score * TO_100[from] / TO_100[to];
  return to === 'POINT_10_DECIMAL' ? Math.round(v * 10) / 10 : to === 'POINT_3' ? Math.min(3, Math.max(1, Math.round(v))) : Math.round(v);
};

const media = (world, m) => m && {
  ...m,
  studios: { nodes: [{ id: 1, name: m.studio, isAnimationStudio: true }] },
  nextAiringEpisode: () => schedule(world, m, m.airing.find(a => a.airingAt > sec)),
  airingSchedule: ({ notYetAired, perPage = 25 }) => ({ nodes: m.airing.filter(a => !notYetAired || a.airingAt > sec).slice(0, perPage).map(a => schedule(world, m, a)) }),
  rankings: m.popularity > 90000 ? [{ rank: 12, type: 'POPULAR', allTime: true, context: 'most popular all time', year: null, season: null }, { rank: 3, type: 'RATED', allTime: false, context: 'highest rated', year: m.seasonYear, season: null }] : [],
  externalLinks: [{ site: 'Crunchyroll', url: `https://www.crunchyroll.com/series/test-${m.id}`, type: 'STREAMING', color: '#F88B24', icon: null }, { site: 'Official Site', url: `https://example.invalid/${m.id}`, type: 'INFO', color: null, icon: null }],
  streamingEpisodes: m.id % 2 ? Array.from({ length: Math.min(m.episodes ?? 6, 12) }, (_, i) => ({ title: `Episode ${i + 1} - Stop number ${i + 1}`, thumbnail: `https://img1.ak.crunchyroll.com/i/spire1/test-${m.id}-${i + 1}.png`, url: `https://www.crunchyroll.com/watch/test-${m.id}-${i + 1}`, site: 'Crunchyroll' })) : [],
  stats: m.stats ?? { scoreDistribution: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((score, i) => ({ score, amount: [40, 60, 90, 200, 500, 1400, 4200, 6100, 3900, 1800][i] + m.id % 37 })) }, // a test can set its own
  characters: ({ perPage = 25 }) => ({ edges: ['Aki Tomoshibi', 'Conductor Ren', 'Old Haru', 'The Ticket Cat', 'Mio Kagari', 'Station Master Yu'].slice(0, perPage).map((full, i) => ({
    role: i < 2 ? 'MAIN' : 'SUPPORTING', node: { name: { full }, image: { large: `https://s4.anilist.co/file/anilistcdn/character/large/b${m.id}${i}-test.png`, medium: `https://s4.anilist.co/file/anilistcdn/character/medium/b${m.id}${i}-test.png` } },
    voiceActors: [{ name: { full: `Test Voice ${i + 1}` }, image: { large: `https://s4.anilist.co/file/anilistcdn/staff/large/n${i}-test.png`, medium: null } }],
  })) }),
  recommendations: ({ perPage = 25 }) => ({ nodes: Array.from({ length: Math.min(perPage, 8) }, (_, i) => ({ rating: 80 - i * 7, mediaRecommendation: media(world, world.shows.get(9500 + (m.id * 3 + i * 11) % 120)) })) }),
  relations: () => ({ edges: m.relations.map(r => ({ relationType: r.relationType, node: media(world, r.node) })) }),
};
const schedule = (world, m, a) => (a ? { id: m.id * 1000 + a.episode, ...a, timeUntilAiring: a.airingAt - sec, media: () => media(world, m) } : null);
const listEntry = (world, u, e) => ({ ...e, score: ({ format }) => inFormat(e.score, u.scoreFormat, format), media: () => media(world, e.media) });

const SORT = {
  ID: (a, b) => a.id - b.id,
  SEARCH_MATCH: (a, b) => b.popularity - a.popularity,
  TRENDING_DESC: (a, b) => b.trending - a.trending || b.popularity - a.popularity,
  POPULARITY_DESC: (a, b) => b.popularity - a.popularity,
  SCORE_DESC: (a, b) => b.averageScore - a.averageScore || b.popularity - a.popularity,
  START_DATE_DESC: (a, b) => fuzzy(b.startDate) - fuzzy(a.startDate) || b.id - a.id,
  FAVOURITES_DESC: (a, b) => b.favourites - a.favourites,
};
function findMedia(world, a) {
  const tag = (m, t) => m.tags.some(x => x.name === t);
  const words = a.search?.toLowerCase().split(/\s+/).filter(Boolean);
  const tests = {
    type: m => m.type === a.type, id_in: m => a.id_in.includes(m.id), id_not_in: m => !a.id_not_in.includes(m.id), isAdult: m => m.isAdult === a.isAdult,
    search: m => { const t = [...Object.values(m.title), ...m.synonyms].join(' ').toLowerCase(); return words.every(w => t.includes(w)); },
    genre: m => m.genres.includes(a.genre), genre_in: m => a.genre_in.some(g => m.genres.includes(g)), genre_not_in: m => !a.genre_not_in.some(g => m.genres.includes(g)),
    tag: m => tag(m, a.tag), tag_in: m => a.tag_in.some(t => tag(m, t)), tag_not_in: m => !a.tag_not_in.some(t => tag(m, t)),
    format: m => m.format === a.format, status: m => m.status === a.status, season: m => m.season === a.season, seasonYear: m => m.seasonYear === a.seasonYear,
    averageScore_greater: m => m.averageScore > a.averageScore_greater, popularity_greater: m => m.popularity > a.popularity_greater, popularity_lesser: m => m.popularity < a.popularity_lesser,
    startDate_greater: m => fuzzy(m.startDate) > a.startDate_greater, startDate_lesser: m => fuzzy(m.startDate) < a.startDate_lesser,
  };
  // AniList ignores an argument that is null or left out
  const on = Object.keys(tests).filter(k => a[k] != null).map(k => tests[k]);
  const order = SORT[a.sort?.[0] ?? 'ID'];
  return [...world.shows.values()].filter(m => on.every(t => t(m))).sort((x, y) => order(x, y) || x.id - y.id);
}

function statistics(u) {
  const all = [...u.entries.values()], seen = all.filter(e => e.progress > 0), scored = all.filter(e => e.score > 0);
  const mean = list => { const s = list.filter(e => e.score > 0); return s.length ? Math.round(s.reduce((n, e) => n + inFormat(e.score, u.scoreFormat, 'POINT_100'), 0) / s.length * 10) / 10 : 0; };
  const eps = e => e.progress + e.repeat * (e.media.episodes ?? 0);
  const group = (list, keys, name) => {
    const by = new Map();
    for (const e of list) for (const k of [keys(e)].flat()) if (k != null) by.set(k, [...(by.get(k) ?? []), e]);
    return [...by].map(([k, es]) => ({ [name]: k, count: es.length, meanScore: mean(es) })).sort((a, b) => b.count - a.count || String(a[name]).localeCompare(String(b[name])));
  };
  const limited = rows => ({ limit }) => rows.slice(0, limit ?? rows.length);
  return {
    count: seen.length, meanScore: mean(scored), episodesWatched: seen.reduce((n, e) => n + eps(e), 0), minutesWatched: seen.reduce((n, e) => n + eps(e) * (e.media.duration ?? 24), 0),
    statuses: group(all, e => e.status, 'status'), formats: group(seen, e => e.media.format, 'format'), lengths: group(seen, e => (e.media.episodes > 100 ? '101+' : e.media.episodes > 16 ? '17-28' : e.media.episodes > 1 ? '7-16' : '1'), 'length'),
    releaseYears: limited(group(seen, e => e.media.seasonYear, 'releaseYear')), startYears: group(seen, e => e.startedAt.year, 'startYear'),
    genres: limited(group(seen, e => e.media.genres, 'genre')), tags: limited(group(seen, e => e.media.tags.map(t => t.name), 'name').map(t => ({ tag: TAGS.find(x => x.name === t.name), count: t.count, meanScore: t.meanScore }))),
    countries: group(seen, e => e.media.countryOfOrigin, 'country'), studios: limited(group(seen, e => e.media.studio, 'studio')),
    voiceActors: limited(Array.from({ length: Math.min(40, seen.length) }, (_, i) => ({ count: 1 + i % 5 }))), staff: limited(Array.from({ length: Math.min(60, seen.length) }, (_, i) => ({ count: 1 + i % 3 }))), scores: group(scored, e => e.score, 'score'),
  };
}
const user = u => ({
  ...u, options: { profileColor: u.profileColor }, mediaListOptions: { scoreFormat: u.scoreFormat }, statistics: () => ({ anime: statistics(u) }),
  stats: { activityHistory: () => { const days = new Map(); for (const a of u.activities) { const d = Math.floor(a.createdAt / 86400) * 86400; days.set(d, (days.get(d) ?? 0) + 1); } return [...days].map(([date, amount]) => ({ date, amount })).sort((a, b) => a.date - b.date); } },
});

function root(world, rider) {
  const accounts = Object.values(world.accounts);
  const readable = id => {
    const u = accounts.find(x => x.id === id);
    if (!u) throw new ApiError('User not found', 404);
    if (u.private && u !== rider) throw new ApiError('Private User', 404);
    return u;
  };
  return {
    Viewer() { if (!rider) throw new ApiError('Unauthorized.', 401); return user(rider); },
    User({ id, name }) {
      const u = accounts.find(x => (id != null ? x.id === id : x.name.toLowerCase() === name?.toLowerCase()));
      if (!u) throw new ApiError('Not Found.', 404);
      return user(u);
    },
    Media({ id }) {
      const m = world.shows.get(id);
      if (!m) throw new ApiError('Not Found.', 404);
      return media(world, m);
    },
    GenreCollection: GENRES,
    MediaTagCollection: TAGS,
    Page({ page, perPage }) {
      const size = Math.min(perPage, 50); // AniList quietly gives 50 when asked for more
      let found;
      const info = new Promise(resolve => { found = resolve; });
      const cut = list => {
        found({ total: list.length, currentPage: page, perPage: size, lastPage: Math.max(1, Math.ceil(list.length / size)), hasNextPage: page * size < list.length });
        return list.slice((page - 1) * size, page * size);
      };
      return {
        pageInfo: () => info,
        media: a => cut(findMedia(world, a)).map(m => media(world, m)),
        mediaList: a => {
          const u = readable(a.userId), by = a.sort?.[0] === 'UPDATED_TIME_DESC' ? (x, y) => y.updatedAt - x.updatedAt : a.sort?.[0] === 'SCORE_DESC' ? (x, y) => y.score - x.score : () => 0;
          return cut([...u.entries.values()].filter(e => (!a.status || e.status === a.status) && (!a.mediaId_in || a.mediaId_in.includes(e.mediaId))).sort(by)).map(e => listEntry(world, u, e));
        },
        airingSchedules: a => cut([...world.shows.values()].flatMap(m => m.airing.map(x => ({ m, x }))).filter(({ x }) => (a.airingAt_greater == null || x.airingAt > a.airingAt_greater) && (a.airingAt_lesser == null || x.airingAt < a.airingAt_lesser))
          .sort((p, q) => p.x.airingAt - q.x.airingAt || p.m.id - q.m.id)).map(({ m, x }) => schedule(world, m, x)),
        activities: a => cut(readable(a.userId).activities.filter(x => (a.createdAt_greater == null || x.createdAt > a.createdAt_greater) && (a.createdAt_lesser == null || x.createdAt < a.createdAt_lesser) && (a.type !== 'ANIME_LIST' || x.__typename === 'ListActivity'))).map(x => ({ ...x, media: media(world, x.media) })),
      };
    },
    MediaListCollection({ userId, userName, status, status_in, status_not, sort }) {
      const u = readable(userId ?? accounts.find(x => x.name === userName)?.id);
      const by = sort?.[0] === 'UPDATED_TIME_DESC' ? (x, y) => y.updatedAt - x.updatedAt : sort?.[0] === 'SCORE_DESC' ? (x, y) => y.score - x.score : () => 0;
      const all = [...u.entries.values()].filter(e => (!status || e.status === status) && (!status_in || status_in.includes(e.status)) && e.status !== status_not).sort(by).map(e => listEntry(world, u, e));
      const groups = new Map();
      for (const e of all) groups.set(e.status, [...(groups.get(e.status) ?? []), e]);
      const lists = [...groups].map(([s, entries]) => ({ name: s[0] + s.slice(1).toLowerCase(), status: s, isCustomList: false, entries }));
      // a custom list repeats entries that are already in a status list
      if (u.name === 'test_rider' && all.length > 1) lists.push({ name: 'Favourite lines', status: null, isCustomList: true, entries: all.slice(0, 2) });
      return { lists };
    },
    SaveMediaListEntry({ mediaId, status, score, progress }) {
      if (!rider) throw new ApiError('Unauthorized.', 401);
      const m = world.shows.get(mediaId);
      if (!m) throw new ApiError('Not Found.', 404);
      const e = rider.entries.get(mediaId) ?? { id: 5_000_000 + mediaId, mediaId, media: m, status: 'CURRENT', progress: 0, score: 0, repeat: 0, startedAt: nothing, completedAt: nothing };
      const before = e.status;
      if (status != null) e.status = status;
      if (progress != null) e.progress = progress;
      if (score != null) e.score = score;
      if (e.status === 'COMPLETED' && before !== 'COMPLETED') { if (progress == null && m.episodes) e.progress = m.episodes; const d = new Date(NOW); e.completedAt = { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() }; }
      world.writes.push({ account: rider.name, mediaId, ...(status != null && { status }), ...(progress != null && { progress }), ...(score != null && { score }) });
      e.updatedAt = sec + world.writes.length;
      rider.entries.set(mediaId, e);
      return listEntry(world, rider, e);
    },
  };
}

// What a log line and a test can tell requests apart by: the fields asked for, never an answer.
function summary(doc) {
  const op = doc.definitions.find(d => d.kind === 'OperationDefinition');
  return { mutation: op.operation === 'mutation', fields: op.selectionSet.selections.map(s => s.name.value) };
}

const HEADERS = { 'Content-Type': 'application/json', 'X-RateLimit-Limit': '90', 'X-RateLimit-Remaining': '88' };
const reply = (status, body, note) => ({ status, headers: HEADERS, body: JSON.stringify(body), note });

/** Understands a request, for a scenario to match on before it is answered. */
export function read({ method, url, body }) {
  if (method !== 'POST' || url.pathname !== '/') throw new MissingFixture(`AniList ${method} ${url.pathname}`);
  const { query, variables = {} } = JSON.parse(body);
  let doc;
  try { doc = parse(query); } catch (e) { throw new MissingFixture(`AniList query that doesn't parse: ${e.message}\n${query}`, { cause: e }); }
  const problems = validate(schema, doc);
  if (problems.length) throw new MissingFixture(`AniList query outside tests/support/services/anilist.graphql: ${problems.map(p => p.message).join(' ')}\n${query}`);
  return { doc, variables, ...summary(doc) };
}

export async function answer(world, { headers }, { doc, variables, mutation, fields }) {
  const token = headers.authorization?.replace(/^Bearer /, '');
  const note = { fields, mutation, variables, personal: !!token };
  const rider = token ? Object.values(world.accounts).find(u => u.token === token) : null;
  if (token && (!rider || world.expired.has(token))) return reply(400, { errors: [{ message: 'Invalid token', status: 400 }], data: null }, note);
  const r = await execute({ schema, document: doc, rootValue: root(world, rider), variableValues: variables, typeResolver: v => v.__typename });
  if (!r.errors) return reply(200, r, note);
  const unexpected = r.errors.find(e => !(e.originalError instanceof ApiError) && !(e instanceof ApiError));
  if (unexpected) throw new MissingFixture(`AniList fixture: ${unexpected.message}`, { cause: unexpected });
  const errors = r.errors.map(e => ({ message: e.message, status: (e.originalError ?? e).status, locations: e.locations }));
  return reply(errors[0].status, { errors, data: r.data }, note);
}
