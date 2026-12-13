// The shows and accounts every fixture is made of. All of it is invented: no real show, person or profile, so nothing
// here can go stale, be personal or be mistaken for a live answer. The same call always makes the same world.

/** A small seeded random number generator (mulberry32), so "random" data is the same on every run. */
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The moment the fixtures happen at. Pages are given the same clock (see fixtures.mjs), so countdowns, "today" and
// years read the same on every run.
export const NOW = Date.UTC(2026, 4, 12, 10, 0, 0);
const DAY = 86400;
const sec = NOW / 1000;

export const GENRES = ['Action', 'Adventure', 'Comedy', 'Drama', 'Ecchi', 'Fantasy', 'Hentai', 'Horror', 'Mahou Shoujo', 'Mecha', 'Music', 'Mystery', 'Psychological', 'Romance', 'Sci-Fi', 'Slice of Life', 'Sports', 'Supernatural', 'Thriller'];
export const TAGS = [
  ['Trains', 'Setting-Scene'], ['Iyashikei', 'Theme-Slice of Life'], ['Shounen', 'Demographic'], ['Tragedy', 'Theme-Drama'], ['Isekai', 'Theme-Fantasy'],
  ['Time Loop', 'Theme-Sci-Fi'], ['Found Family', 'Theme-Drama'], ['School', 'Setting-Scene'], ['Gore', 'Theme-Action'], ['Nudity', 'Theme-Other'],
  ['Chibi', 'Technical'], ['Swordplay', 'Theme-Action'], ['Space', 'Setting-Universe'], ['Cooking', 'Theme-Other'],
].map(([name, category], i) => ({ id: i + 1, name, category, isAdult: false }));
const STUDIOS = ['Studio Lantern', 'Night Yard', 'Paperwork Pictures', 'Tanuki Line', 'Ninth Platform'];
const COLORS = ['#e4a15d', '#5dbbe4', '#e45d86', '#7be45d', '#a15de4', '#e4d65d', '#5de4c0', '#6b7de4'];
const img = (kind, id, size = 'large') => `https://s4.anilist.co/file/anilistcdn/media/anime/${kind}/${size}/bx${id}-test.png`;

// What a show has unless it says otherwise.
function show(id, english, o = {}) {
  const year = o.year ?? 2022, r = random(id), pick = list => list[Math.floor(r() * list.length)];
  const season = o.season === undefined ? pick(['WINTER', 'SPRING', 'SUMMER', 'FALL']) : o.season;
  const month = { WINTER: 1, SPRING: 4, SUMMER: 7, FALL: 10 }[season] ?? 6;
  const genres = o.genres ?? [...new Set([pick(GENRES.filter(g => !['Hentai', 'Ecchi', 'Horror'].includes(g))), pick(['Drama', 'Comedy', 'Adventure', 'Slice of Life'])])];
  const episodes = o.episodes === undefined ? 12 : o.episodes, popularity = o.popularity ?? 20000 + Math.floor(r() * 80000);
  return {
    id, idMal: id + 500000, type: 'ANIME', title: { english, romaji: o.romaji ?? `${english} (romaji)`, native: o.native ?? `試験作品 ${id}` },
    synonyms: [], format: o.format ?? 'TV', status: o.status ?? 'FINISHED', description: `${english} is an invented show for Animetro's tests.<br><br>A conductor, a lantern and one last train.`,
    episodes, duration: o.duration ?? (o.format === 'MOVIE' ? 110 : 24), season, seasonYear: year, source: 'ORIGINAL', countryOfOrigin: 'JP',
    startDate: { year, month, day: 5 }, endDate: o.status && o.status !== 'FINISHED' ? { year: null, month: null, day: null } : { year, month: Math.min(12, month + 2), day: 24 },
    averageScore: o.score ?? 62 + Math.floor(r() * 26), meanScore: o.score ?? 70, popularity, favourites: Math.floor(popularity / 30), trending: Math.floor(r() * 400),
    genres, isAdult: !!o.adult, bannerImage: o.banner === false ? null : `https://s4.anilist.co/file/anilistcdn/media/anime/banner/${id}-test.png`,
    coverImage: { extraLarge: img('cover', id, 'large'), large: img('cover', id, 'medium'), medium: img('cover', id, 'small'), color: COLORS[id % COLORS.length] },
    siteUrl: `https://anilist.co/anime/${id}`, hashtag: null, studio: STUDIOS[id % STUDIOS.length],
    tags: (o.tags ?? [pick(TAGS).name, 'Trains']).filter((t, i, all) => all.indexOf(t) === i).map((name, i) => ({ ...TAGS.find(t => t.name === name), rank: 90 - i * 12, isMediaSpoiler: false })),
    relations: [], airing: o.airing ?? [], trailer: o.trailer ?? null,
  };
}
const relate = (a, type, b, back) => { a.relations.push({ relationType: type, node: b }); if (back) b.relations.push({ relationType: back, node: a }); };

export const ID = { lantern: 9101, lantern2: 9102, lanternMovie: 9103, lanternSide: 9104, lanternRecap: 9105, lanternSpin: 9106, lantern3: 9107, lanternAlt: 9108, harbor: 9201, last: 9202, long: 9203, airing: 9204, unscheduled: 9205, planned: 9206, adult: 9301, paused: 9207 };

/** Every show, by id. */
export function makeShows() {
  const ep = (first, days, n = 12) => Array.from({ length: n }, (_, i) => ({ episode: first + i, airingAt: sec + Math.round((days + i * 7) * DAY) }));
  const list = [
    show(ID.lantern, 'Paper Lantern Express', { year: 2019, popularity: 180000, score: 84, romaji: 'Kami Chouchin Kyuukou', genres: ['Adventure', 'Fantasy'], tags: ['Trains', 'Found Family'], trailer: { id: 'testTrailer1', site: 'youtube' } }),
    show(ID.lantern2, 'Paper Lantern Express: Second Departure', { year: 2021, popularity: 140000, score: 86, genres: ['Adventure', 'Fantasy'], tags: ['Trains', 'Found Family'] }),
    show(ID.lanternMovie, 'Paper Lantern Express the Movie', { year: 2022, format: 'MOVIE', episodes: 1, popularity: 90000, score: 82, genres: ['Adventure', 'Fantasy'] }),
    show(ID.lanternSide, 'Paper Lantern Express: Night Shift', { year: 2020, format: 'OVA', episodes: 2, popularity: 60000, score: 74 }),
    show(ID.lanternRecap, 'Paper Lantern Express: Looking Back', { year: 2021, format: 'SPECIAL', episodes: 1, popularity: 12000, score: 61 }),
    show(ID.lanternSpin, 'Lantern Junior', { year: 2021, format: 'TV_SHORT', duration: 5, popularity: 18000, score: 66, tags: ['Chibi'] }),
    show(ID.lantern3, 'Paper Lantern Express: Terminus', { year: 2026, season: 'SPRING', status: 'RELEASING', episodes: 24, popularity: 70000, score: 88, airing: ep(7, 0.2, 18) }),
    show(ID.lanternAlt, 'Paper Lantern Express (1988)', { year: 1988, popularity: 9000, score: 71 }),
    show(ID.harbor, 'Harbor of Small Gods', { year: 2023, popularity: 95000, score: 79, genres: ['Slice of Life', 'Supernatural'], tags: ['Iyashikei', 'Found Family'] }),
    show(ID.last, 'One Stop Before Dawn', { year: 2024, episodes: 12, popularity: 52000, score: 81, genres: ['Drama', 'Mystery'] }),
    show(ID.long, 'Grand Circle Line', { year: 2005, episodes: 250, popularity: 130000, score: 77, genres: ['Action', 'Adventure'], tags: ['Shounen', 'Swordplay'] }),
    show(ID.airing, 'Platform Zero', { year: 2026, season: 'SPRING', status: 'RELEASING', episodes: 12, popularity: 64000, score: 75, genres: ['Sci-Fi', 'Thriller'], tags: ['Time Loop', 'Space'], airing: ep(6, 1.4, 7) }),
    show(ID.unscheduled, 'Slow Freight', { year: 2025, status: 'RELEASING', episodes: null, popularity: 21000, score: 70 }),
    show(ID.planned, 'A Kettle for the Conductor', { year: 2020, format: 'MOVIE', episodes: 1, popularity: 41000, score: 83, genres: ['Slice of Life', 'Comedy'], tags: ['Iyashikei', 'Cooking'] }),
    show(ID.paused, 'The Understudy Detective', { year: 2018, episodes: 24, popularity: 73000, score: 76, genres: ['Mystery', 'Comedy'] }),
    show(ID.adult, 'Midnight Coach', { year: 2021, episodes: 2, popularity: 5000, score: 60, adult: true, genres: ['Hentai'], tags: ['Nudity'] }),
  ];
  const by = Object.fromEntries(list.map(m => [m.id, m]));
  relate(by[ID.lantern], 'SEQUEL', by[ID.lantern2], 'PREQUEL');
  relate(by[ID.lantern2], 'SEQUEL', by[ID.lanternMovie], 'PREQUEL');
  relate(by[ID.lanternMovie], 'SEQUEL', by[ID.lantern3], 'PREQUEL');
  relate(by[ID.lantern], 'SIDE_STORY', by[ID.lanternSide], 'PARENT');
  relate(by[ID.lantern], 'SUMMARY', by[ID.lanternRecap], 'PARENT');
  relate(by[ID.lantern], 'SPIN_OFF', by[ID.lanternSpin], 'PARENT');
  relate(by[ID.lantern], 'ALTERNATIVE', by[ID.lanternAlt], 'ALTERNATIVE');

  // Filler: enough shows for paging, search, the gacha and recommendations, spread over genres, years and scores.
  const A = ['Copper', 'Silent', 'Borrowed', 'Seventh', 'Glass', 'Wandering', 'Salt', 'Crooked', 'Velvet', 'Hollow', 'Electric', 'Patient'];
  const B = ['Orchard', 'Signal', 'Detective', 'Kingdom', 'Garden', 'Orchestra', 'Meridian', 'Cathedral', 'Courier', 'Lighthouse'];
  for (let i = 0; i < 120; i++) {
    const r = random(7000 + i), airs = i % 10 === 3;
    list.push(show(9500 + i, `${A[i % A.length]} ${B[(i * 7 + Math.floor(i / A.length)) % B.length]}`, {
      year: airs ? 2026 : 1994 + (i * 5) % 32, ...(airs ? { status: 'RELEASING', episodes: 12, airing: ep(5, (i % 70) / 10 + 0.05, 8) } : {}),
      format: i % 9 === 4 ? 'MOVIE' : i % 11 === 5 ? 'ONA' : 'TV', ...(i % 9 === 4 && !airs ? { episodes: 1 } : {}),
      popularity: i % 4 === 1 ? 2000 + Math.floor(r() * 11000) : 16000 + Math.floor(r() * 90000), score: 58 + Math.floor(r() * 34),
    }));
  }
  return new Map(list.map(m => [m.id, m]));
}

const date = s => { const d = new Date(s * 1000); return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() }; };
let entryId = 0;
const entry = (media, status, progress, o = {}) => ({
  id: ++entryId, mediaId: media.id, media, status, progress, score: o.score ?? 0, repeat: o.repeat ?? 0, updatedAt: o.at ?? sec - 3 * DAY,
  startedAt: o.started ?? date((o.at ?? sec) - 40 * DAY), completedAt: status === 'COMPLETED' && o.dated !== false ? date(o.at ?? sec - 3 * DAY) : { year: null, month: null, day: null },
});

/**
 * The accounts. Each has a synthetic name and, where it can log in, a synthetic token.
 *   rider     can write; a list of every kind of entry            other     can write; its own small list
 *   reader    a username only (read only)                        empty     can write; nothing on its list
 *   large     can write; every show in the catalogue, a long history and the longest name AniList allows (20)
 *   private   a username whose list AniList won't show
 */
export function makeAccounts(shows) {
  entryId = 0;
  const m = id => shows.get(id), filler = n => shows.get(9500 + n);
  const user = (id, name, o) => ({
    id, name, token: null, scoreFormat: 'POINT_10', avatar: { large: `https://s4.anilist.co/file/anilistcdn/user/avatar/large/b${id}-test.png`, medium: null },
    bannerImage: null, siteUrl: `https://anilist.co/user/${name}`, createdAt: Date.UTC(2018, 5, 1) / 1000, profileColor: 'blue', private: false, entries: new Map(), activities: [], ...o,
  });
  const put = (u, ...entries) => { for (const e of entries) u.entries.set(e.mediaId, e); return u; };
  const log = (u, n, every) => { // an activity feed, newest first
    const kinds = ['watched episode', 'watched episode', 'completed', 'plans to watch'], all = [...u.entries.values()];
    if (!all.length) return u;
    u.activities = Array.from({ length: n }, (_, i) => {
      const status = kinds[i % kinds.length];
      return { __typename: i % 17 === 9 ? 'TextActivity' : 'ListActivity', id: 900000 - i, status, progress: status.startsWith('watched') ? String(1 + (i % 12)) : null, createdAt: sec - 3600 - i * every, media: all[(i * 5) % all.length].media };
    });
    return u;
  };

  const rider = put(user(101, 'test_rider', { token: 'synthetic-token-rider', bannerImage: 'https://s4.anilist.co/file/anilistcdn/user/banner/b101-test.png' }),
    entry(m(ID.harbor), 'CURRENT', 4, { at: sec - 2 * DAY }), entry(m(ID.last), 'CURRENT', 11, { at: sec - DAY }), entry(m(ID.airing), 'CURRENT', 5, { at: sec - 4 * DAY }),
    entry(m(ID.lantern3), 'CURRENT', 4, { at: sec - 5 * DAY }), entry(m(ID.unscheduled), 'CURRENT', 8, { at: sec - 6 * DAY }), entry(m(ID.paused), 'PAUSED', 9, { at: sec - 90 * DAY }),
    entry(m(ID.planned), 'PLANNING', 0), ...[0, 1, 2, 5, 6, 7].map(n => entry(filler(n), 'PLANNING', 0)),
    entry(m(ID.lantern), 'COMPLETED', 12, { score: 9, at: sec - 700 * DAY, repeat: 1 }),
    entry(m(ID.lanternSide), 'COMPLETED', 2, { score: 8, at: sec - 640 * DAY }),
    entry(filler(8), 'COMPLETED', filler(8).episodes, { at: sec - 30 * DAY }), entry(filler(9), 'COMPLETED', filler(9).episodes, { at: sec - 60 * DAY }),
    entry(filler(10), 'COMPLETED', filler(10).episodes, { at: sec - 120 * DAY }), entry(filler(11), 'COMPLETED', filler(11).episodes, { at: sec - 400 * DAY, dated: false }),
    ...[12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 24, 25].map((n, i) => entry(filler(n), 'COMPLETED', filler(n).episodes, { score: 5 + (i % 6), at: sec - (90 + i * 55) * DAY })),
    entry(filler(26), 'DROPPED', 3, { at: sec - 300 * DAY }), entry(m(ID.adult), 'COMPLETED', 2, { score: 6, at: sec - 200 * DAY }));
  const other = put(user(102, 'other_rider', { token: 'synthetic-token-other', profileColor: 'green', scoreFormat: 'POINT_5' }),
    entry(m(ID.harbor), 'CURRENT', 9), entry(m(ID.lantern), 'COMPLETED', 12, { score: 4, at: sec - 500 * DAY }), entry(m(ID.planned), 'PLANNING', 0), entry(filler(0), 'PLANNING', 0),
    entry(filler(30), 'COMPLETED', filler(30).episodes, { at: sec - 20 * DAY }), entry(filler(8), 'COMPLETED', filler(8).episodes, { score: 3, at: sec - 80 * DAY }));
  const reader = put(user(103, 'quiet_reader', { scoreFormat: 'POINT_100' }), ...[...rider.entries.values()].slice(0, 16).map(e => entry(e.media, e.status, e.progress, { score: e.score * 10, at: e.updatedAt })));
  const empty = user(104, 'new_rider', { token: 'synthetic-token-empty', createdAt: sec - 3 * DAY });
  const large = put(user(105, 'grand_circle_rider_8', { token: 'synthetic-token-large', profileColor: 'orange' }),
    ...[...shows.values()].filter(x => !x.isAdult).map((x, i) => {
      const status = x.status === 'RELEASING' || i % 13 === 0 ? 'CURRENT' : i % 11 === 0 ? 'PLANNING' : i % 17 === 0 ? 'PAUSED' : i % 23 === 0 ? 'DROPPED' : 'COMPLETED';
      const aired = x.airing[0] ? x.airing[0].episode - 1 : x.episodes ?? 10;
      return entry(x, status, status === 'COMPLETED' ? aired : status === 'PLANNING' ? 0 : Math.max(1, Math.floor(aired / 2)), { score: status === 'COMPLETED' && i % 3 ? 4 + (i % 7) : 0, at: sec - (i * 13 + 1) * DAY });
    }));
  const hidden = user(106, 'private_rider', { private: true });
  log(rider, 60, 40000);
  log(reader, 20, 50000);
  log(other, 20, 60000);
  log(large, 420, 9000);
  return { rider, other, reader, empty, large, private: hidden };
}
