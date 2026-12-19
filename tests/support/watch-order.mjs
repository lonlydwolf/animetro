// Franchises for the watch-order tests only (the line page, and My map where it must agree with it). A test adds one
// to its own world (world.shows, an account's entries), so nothing else in the catalogue changes: other pages,
// searches and pictures never see these shows. All invented.
//
// Signal Tower is built so that each choice the line page makes shows up in what it draws:
//   - release and story order differ: Signal Tower Zero is a prequel film released after the second season, and the
//     extras hang off the season they belong to, not the one before them by date
//   - every train service has stops of its own, with each reason the page can give for an extra
//   - runtimes and episode counts are missing where AniList leaves them out (a movie with neither, a season and an
//     OVA without a duration), two entries aren't out yet, one is a recap, and one related id AniList never returns
//
//   id    title                 format   start      eps x min   list count  linked from          comes out as
//   9801  Signal Tower          TV       2018-01    12 x 24     200000      (anchor)             main, Express
//   9802  Signal Tower II       TV       2020-01    12 x -      150000      sequel of 9801       main, Express
//   9803  Signal Tower Zero     MOVIE    2022-07     - x -       90000      prequel of 9801      main, Express (45%)
//   9804  Signal Tower Digest   MOVIE    2021-04     1 x 95       8000      sequel of 9802       main, Local: few lists (4%)
//   9805  Signal Tower III      TV       2027-01, not out yet     30000      sequel of 9804       main, Express
//   9806  Night Shift           OVA      2019-04     2 x 30      80000      side story of 9802   Rapid (40%)
//   9807  Static Special        SPECIAL  2018-10     1 x 24       6000      side story of 9801   Local (3%)
//   9808  Tower Shorts          ONA      2021-10     6 x 8      100000      side story of 9802   Local: 8-minute extra
//   9809  Archive Reel          OVA      2023-01     1 x -      unknown      side story of 9801   Local: list count unknown
//   9810  Tower Recap           SPECIAL  2019-07     1 x 24      15000      summary of 9801      recap, Local
//   9811  Relay Point           ONA      2026-10, not out yet      3000      side story of 9802   Rapid: not out yet
//   9812  Last Transmission     MOVIE    2026-01     1 x 70      10000      side story of 9802   Rapid: new, too early to judge
//   9813  Signal Tower (2010)   TV       2010-10    12 x 24      20000      alternative of 9801  transfer: other version
//   9814  Tower Kids            TV       2024-04    12 x 24      25000      spin-off of 9808     transfer: spin-off
//   9815  Tower Theme           MUSIC    2019-01     1 x 4       40000      side story of 9801   not shown
//   9899  (AniList returns nothing for it)                                  side story of 9801   not shown
import { ID, NOW } from './catalog.mjs';

export const TOWER = {
  tower: 9801, tower2: 9802, zero: 9803, digest: 9804, tower3: 9805, nightShift: 9806, staticSpecial: 9807, shorts: 9808,
  archive: 9809, recap: 9810, upcoming: 9811, fresh: 9812, alt: 9813, spin: 9814, theme: 9815, gone: 9899,
};

const MONTH = { WINTER: 1, SPRING: 4, SUMMER: 7, FALL: 10 };
// A show shaped like the catalogue's (any of its shows is the template), with everything the line reads given here.
function make(template, id, english, { format, status = 'FINISHED', season, year, episodes, duration, popularity, tags = ['Trains'] }) {
  const month = MONTH[season], swap = url => url?.replace(String(template.id), String(id));
  return {
    ...template, id, idMal: null, title: { english, romaji: english, native: `試験線 ${id}` }, synonyms: [],
    format, status, episodes, duration, season, seasonYear: year, startDate: { year, month, day: 5 },
    endDate: status === 'FINISHED' ? { year, month: Math.min(12, month + 2), day: 24 } : { year: null, month: null, day: null },
    popularity, favourites: Math.floor((popularity ?? 0) / 30), averageScore: 70, meanScore: 70, isAdult: false,
    bannerImage: swap(template.bannerImage), coverImage: Object.fromEntries(Object.entries(template.coverImage).map(([k, v]) => [k, k === 'color' ? v : swap(v)])),
    siteUrl: `https://anilist.co/anime/${id}`,
    tags: tags.map((name, i) => ({ ...template.tags.find(t => t.name === 'Trains'), name, rank: 90 - i * 12 })),
    relations: [], airing: [], trailer: null,
  };
}
const relate = (a, type, b, back) => { a.relations.push({ relationType: type, node: b }); if (back) b.relations.push({ relationType: back, node: a }); };

/** Adds Signal Tower to `shows` (a world's, or makeShows()'s) and returns its shows by name (see TOWER). */
export function addSignalTower(shows) {
  const t = shows.get(ID.lantern), T = TOWER;
  const s = {
    tower: make(t, T.tower, 'Signal Tower', { format: 'TV', season: 'WINTER', year: 2018, episodes: 12, duration: 24, popularity: 200000 }),
    tower2: make(t, T.tower2, 'Signal Tower II', { format: 'TV', season: 'WINTER', year: 2020, episodes: 12, duration: null, popularity: 150000 }),
    zero: make(t, T.zero, 'Signal Tower Zero', { format: 'MOVIE', season: 'SUMMER', year: 2022, episodes: null, duration: null, popularity: 90000 }),
    digest: make(t, T.digest, 'Signal Tower Digest', { format: 'MOVIE', season: 'SPRING', year: 2021, episodes: 1, duration: 95, popularity: 8000 }),
    tower3: make(t, T.tower3, 'Signal Tower III', { format: 'TV', status: 'NOT_YET_RELEASED', season: 'WINTER', year: 2027, episodes: null, duration: null, popularity: 30000 }),
    nightShift: make(t, T.nightShift, 'Night Shift', { format: 'OVA', season: 'SPRING', year: 2019, episodes: 2, duration: 30, popularity: 80000 }),
    staticSpecial: make(t, T.staticSpecial, 'Static Special', { format: 'SPECIAL', season: 'FALL', year: 2018, episodes: 1, duration: 24, popularity: 6000 }),
    shorts: make(t, T.shorts, 'Tower Shorts', { format: 'ONA', season: 'FALL', year: 2021, episodes: 6, duration: 8, popularity: 100000 }),
    archive: make(t, T.archive, 'Archive Reel', { format: 'OVA', season: 'WINTER', year: 2023, episodes: 1, duration: null, popularity: null }),
    recap: make(t, T.recap, 'Tower Recap', { format: 'SPECIAL', season: 'SUMMER', year: 2019, episodes: 1, duration: 24, popularity: 15000 }),
    upcoming: make(t, T.upcoming, 'Relay Point', { format: 'ONA', status: 'NOT_YET_RELEASED', season: 'FALL', year: 2026, episodes: 4, duration: 24, popularity: 3000 }),
    fresh: make(t, T.fresh, 'Last Transmission', { format: 'MOVIE', season: 'WINTER', year: 2026, episodes: 1, duration: 70, popularity: 10000 }),
    alt: make(t, T.alt, 'Signal Tower (2010)', { format: 'TV', season: 'FALL', year: 2010, episodes: 12, duration: 24, popularity: 20000 }),
    spin: make(t, T.spin, 'Tower Kids', { format: 'TV', season: 'SPRING', year: 2024, episodes: 12, duration: 24, popularity: 25000 }),
    theme: make(t, T.theme, 'Tower Theme', { format: 'MUSIC', season: 'WINTER', year: 2019, episodes: 1, duration: 4, popularity: 40000 }),
  };
  // linked to, but never in an answer: AniList left it out (removed, or hidden from this client)
  const gone = make(t, T.gone, 'Unlisted Broadcast', { format: 'OVA', season: 'SUMMER', year: 2020, episodes: 1, duration: 24, popularity: 500 });
  relate(s.tower, 'SEQUEL', s.tower2, 'PREQUEL');
  relate(s.zero, 'SEQUEL', s.tower, 'PREQUEL');
  relate(s.tower2, 'SEQUEL', s.digest, 'PREQUEL');
  relate(s.digest, 'SEQUEL', s.tower3, 'PREQUEL');
  relate(s.tower, 'SIDE_STORY', s.staticSpecial, 'PARENT');
  relate(s.tower, 'SIDE_STORY', s.archive, 'PARENT');
  relate(s.tower, 'SUMMARY', s.recap, 'PARENT');
  relate(s.tower, 'ALTERNATIVE', s.alt, 'ALTERNATIVE');
  relate(s.tower, 'SIDE_STORY', s.theme, 'PARENT');
  relate(s.tower, 'SIDE_STORY', gone);
  for (const x of [s.nightShift, s.shorts, s.upcoming, s.fresh]) relate(s.tower2, 'SIDE_STORY', x, 'PARENT');
  relate(s.shorts, 'SPIN_OFF', s.spin, 'PARENT');
  for (const x of Object.values(s)) shows.set(x.id, x);
  return s;
}

/**
 * Night Ferry, for the stops that only their tags decide, so My map and the line page can be held to the same services:
 *
 *   id    title                    format   start    eps x min   list count   linked from            comes out as
 *   9701  Night Ferry              TV       2016-01   12 x 24      100000      (anchor)               main, Express
 *   9702  Night Ferry II           TV       2018-01   12 x 24       80000      sequel of 9701         main, Express
 *   9703  Night Ferry: Last Light  SPECIAL  2019-10    2 x 60       20000      sequel of 9702         main, Express: the finale (20%)
 *   9704  Night Ferry Minis        OVA      2017-07    4 x 20       22000      side story of 9701     Local: chibi comedy short (22%)
 *   9705  Harbor Lights            OVA      2017-04    1 x 30       30000      side story of 9702     Rapid (30%)
 */
export const FERRY = { ferry: 9701, ferry2: 9702, finale: 9703, minis: 9704, harbor: 9705 };
export function addNightFerry(shows) {
  const t = shows.get(ID.lantern), F = FERRY;
  const s = {
    ferry: make(t, F.ferry, 'Night Ferry', { format: 'TV', season: 'WINTER', year: 2016, episodes: 12, duration: 24, popularity: 100000 }),
    ferry2: make(t, F.ferry2, 'Night Ferry II', { format: 'TV', season: 'WINTER', year: 2018, episodes: 12, duration: 24, popularity: 80000 }),
    finale: make(t, F.finale, 'Night Ferry: Last Light', { format: 'SPECIAL', season: 'FALL', year: 2019, episodes: 2, duration: 60, popularity: 20000 }),
    minis: make(t, F.minis, 'Night Ferry Minis', { format: 'OVA', season: 'SUMMER', year: 2017, episodes: 4, duration: 20, popularity: 22000, tags: ['Chibi', 'Trains'] }),
    harbor: make(t, F.harbor, 'Harbor Lights', { format: 'OVA', season: 'SPRING', year: 2017, episodes: 1, duration: 30, popularity: 30000 }),
  };
  relate(s.ferry, 'SEQUEL', s.ferry2, 'PREQUEL');
  relate(s.ferry2, 'SEQUEL', s.finale, 'PREQUEL');
  relate(s.ferry, 'SIDE_STORY', s.minis, 'PARENT');
  relate(s.ferry2, 'SIDE_STORY', s.harbor, 'PARENT');
  for (const x of Object.values(s)) shows.set(x.id, x);
  return s;
}

/**
 * A franchise too big to map: a hub with `sides` side stories, more than the line's 120 stops. Each side story is an
 * OVA of 1 x 24 minutes on 1000 lists, released in 2016; the hub is a 12 x 24 TV series on 50000.
 */
export const HUB = 9900, HUB_SIDE = 98001;
export function addHugeFranchise(shows, sides = 130) {
  const t = shows.get(ID.lantern);
  const hub = make(t, HUB, 'Grand Junction', { format: 'TV', season: 'SPRING', year: 2015, episodes: 12, duration: 24, popularity: 50000 });
  shows.set(HUB, hub);
  for (let i = 0; i < sides; i++) {
    const side = make(t, HUB_SIDE + i, `Grand Junction Platform ${i + 1}`, { format: 'OVA', season: 'SPRING', year: 2016, episodes: 1, duration: 24, popularity: 1000 });
    relate(hub, 'SIDE_STORY', side, 'PARENT');
    shows.set(side.id, side);
  }
  return hub;
}

/** Puts list entries on `account` (one of world.accounts): [show, status, progress, { repeat }] each. */
export function putEntries(account, entries) {
  for (const [media, status, progress, { repeat = 0 } = {}] of entries) {
    const nothing = { year: null, month: null, day: null };
    account.entries.set(media.id, {
      id: 6_000_000 + media.id, mediaId: media.id, media, status, progress, score: 0, repeat, updatedAt: 1778000000,
      startedAt: nothing, completedAt: status === 'COMPLETED' ? { year: 2025, month: 3, day: 1 } : nothing,
    });
  }
}

/** The rider's history on Signal Tower that the line tests use, with every kind of entry the page tells apart. */
export function riderHistory(account, s) {
  putEntries(account, [
    [s.tower, 'COMPLETED', 12, { repeat: 1 }],
    [s.staticSpecial, 'REPEATING', 0], // rewatching from the start: the page still counts it as ridden
    [s.tower2, 'CURRENT', 5],
    [s.recap, 'COMPLETED', 1],
    [s.nightShift, 'PLANNING', 0],
    [s.alt, 'COMPLETED', 12], // a transfer, not a stop
  ]);
}

/**
 * Signal Tower II still on air, for the tests of a stop still airing (the plain line has none): RELEASING, with `out`
 * of its 12 episodes aired and the rest one a week, the next in `days` days. AniList's own answer has the next one as
 * nextAiringEpisode; asAnswer() gives plain Node the same.
 */
export function airSignalTower(s, { out = 7, days = 2 } = {}) {
  const sec = NOW / 1000;
  Object.assign(s.tower2, {
    status: 'RELEASING', endDate: { year: null, month: null, day: null },
    airing: Array.from({ length: 12 - out }, (_, i) => ({ episode: out + 1 + i, airingAt: sec + Math.round((days + i * 7) * 864e2) })),
  });
  return s.tower2;
}

/** A catalogue show as AniList's answer to the line's query has it (relations as edges), for tests in plain Node. */
export const asAnswer = m => m && ({
  ...m, relations: { edges: m.relations.map(r => ({ relationType: r.relationType, node: { id: r.node.id, type: 'ANIME' } })) },
  nextAiringEpisode: next(m),
});
// the next episode to air as the made-up AniList answers it (tests/support/services/anilist.mjs), or null
function next(m) {
  const a = m.airing?.find(x => x.airingAt > NOW / 1000);
  return a ? { episode: a.episode, timeUntilAiring: a.airingAt - NOW / 1000 } : null;
}
