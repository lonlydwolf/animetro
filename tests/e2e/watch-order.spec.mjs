// The line page (line.html) as it draws a watch order today, on Signal Tower (tests/support/watch-order.mjs): a franchise
// whose release and story orders differ and whose Express, Rapid and Local lines each have stops of their own. It pins
// what the page shows now, ahead of moving its arithmetic out of the page, and is not a wish list: a number here that
// looks odd is what the page says, and the notes say so. Every number is worked out by hand from the fixture's table:
//
//   stop (not out yet: never counted)   eps  min each  minutes   on the rider's list (riderHistory)   ridden
//   Signal Tower                        12   24        288       Completed                            288
//   Signal Tower II                     12   24 *      288       Watching 5                           120
//   Signal Tower Zero                    1 * 100 *     100       -                                      0
//   Signal Tower III                     0 (not out)     0       -                                      0
//   Night Shift                          2   30         60       Planning                               0
//   Last Transmission                    1   70         70       -                                      0
//   Relay Point                          0 (not out)     0       -                                      0
//   Signal Tower Digest                  1   95         95       -                                      0
//   Static Special                       1   24         24       Rewatching, at episode 0              24
//   Tower Shorts                         6    8         48       -                                      0
//   Archive Reel                         1   24 *       24       -                                      0
//   Tower Recap                          1   24         24       Completed                             24
//   * AniList left it out; the page assumes 1 episode for a movie, 100 minutes for a movie and 24 for anything else,
//     and says so: on the stop ("length unknown, assumed 24 min"), as "about" on the ride time and share ridden, and in
//     a note under the totals (Express and Rapid: Signal Tower II and Zero; the Local: Archive Reel too).
//
//   Express  3 stops +1 coming  25 eps   676 min = 11h 16m   ridden 408 = 6h 48m, 60%   8 eps left
//   Rapid    5 stops +2 coming  28 eps   806 min = 13h 26m   ridden 408,          51%   11 eps left
//   Local   10 stops +2 coming  38 eps  1021 min = 17h 1m    ridden 456 = 7h 36m, 45%   19 eps left (Tower Recap counts)
import { test, expect, settled } from './fixtures.mjs';
import { addSignalTower, addNightFerry, addHugeFranchise, airSignalTower, riderHistory, putEntries, TOWER, HUB, HUB_SIDE } from '../support/watch-order.mjs';
import { ID } from '../support/catalog.mjs';
import { lastCard, watchCards } from './cards.mjs';

const T = {
  tower: 'Signal Tower', tower2: 'Signal Tower II', zero: 'Signal Tower Zero', digest: 'Signal Tower Digest', tower3: 'Signal Tower III',
  nightShift: 'Night Shift', staticSpecial: 'Static Special', shorts: 'Tower Shorts', archive: 'Archive Reel', recap: 'Tower Recap',
  upcoming: 'Relay Point', fresh: 'Last Transmission',
};
// The junctions, as the rows below write them: the other version hangs off Signal Tower, the spin-off off Tower Shorts or,
// where that stop isn't shown, the nearest shown stop before it in the order on screen.
const ALT = '↳ Transfer to the earlier version (2010): Signal Tower (2010)', SPIN = '↳ Branch line: spin-off: Tower Kids';
const ALT_LISTED = `${ALT} [Completed]`;

// Why an extra is where it is: the tag on each stop that has one ("skip:" when the page marks it as one most people skip)
const REASON = {
  [T.digest]: 'skip: Few lists vs main show: 4%',
  [T.staticSpecial]: 'skip: Side story · lists vs main show: 3%',
  [T.shorts]: 'skip: Side story · 8-minute extra',
  [T.archive]: 'skip: Side story · list count unknown',
  [T.recap]: 'skip: Recap, safe to skip',
  [T.nightShift]: 'Side story · lists vs main show: 40%',
  [T.upcoming]: 'Side story · not out yet',
  [T.fresh]: 'Side story · new, too early to judge',
};
const SOON = { [T.tower3]: 'Under construction, opens 2027', [T.upcoming]: 'Under construction, opens 2026' };
const LISTED = { [T.tower]: 'Completed', [T.staticSpecial]: 'Rewatching', [T.tower2]: 'Watching 5/12', [T.recap]: 'Completed', [T.nightShift]: 'Planning' };
const NOTE = {
  express: 'Express: only the main story, the TV seasons and movies that continue it.',
  rapid: 'Rapid: the main story plus the extras most fans watch.',
  local: 'Local: every stop. Extras most people skip are labelled.',
};
// the stops counted, and those not out yet as a note beside them ("+1 coming"), which the share card puts in brackets
const SUMMARY = { express: ['3 stops +1 coming', '25 episodes', 'about 11h 16m ride time'], rapid: ['5 stops +2 coming', '28 episodes', 'about 13h 26m ride time'], local: ['10 stops +2 coming', '38 episodes', 'about 17h 1m ride time'] };
// the note under the totals: what they rest on guesses about
const GUESSES = { express: "2 stops' lengths are estimated", rapid: "2 stops' lengths are estimated", local: "3 stops' lengths are estimated" };
const facts = (summary, order) => [summary[0].replace(/ \+(\d+) coming$/, ' (+$1 coming)'), ...summary.slice(1), `${order} order`].join('  ·  ');
const SKIPPED = { express: '8 stops skipped', rapid: '5 stops skipped', local: null }; // the count that opens the list of them
const RIDDEN = {
  express: { progress: 'test_rider: about 60% of the line ridden (about 6h 48m).', card: 'test_rider has ridden about 60% of the line', arrive: '8 episodes left. At 3 a day you arrive on May 15, 2026, 3 days from now.' },
  rapid: { progress: 'test_rider: about 51% of the line ridden (about 6h 48m).', card: 'test_rider has ridden about 51% of the line', arrive: '11 episodes left. At 3 a day you arrive on May 16, 2026, 4 days from now.' },
  local: { progress: 'test_rider: about 45% of the line ridden (about 7h 36m).', card: 'test_rider has ridden about 45% of the line', arrive: '19 episodes left. At 3 a day you arrive on May 19, 2026, 7 days from now.' },
};

// Each order and service, for the rider with riderHistory(): the rows of the line (stops and junctions, top to bottom),
// "You are here", what the share card shows for each stop (here, done = ridden, soon = not out yet, todo), what
// + Planning is offered on (every unlisted stop), and how many Add all asks about (only those out already).
const LINES = {
  'release express': {
    rows: [T.tower, ALT_LISTED, T.tower2, SPIN, T.zero, T.tower3],
    here: T.tower2, card: 'done here todo soon', plan: [T.zero, T.tower3], all: 1,
  },
  'release rapid': {
    rows: [T.tower, ALT_LISTED, T.nightShift, T.tower2, SPIN, T.zero, T.fresh, T.upcoming, T.tower3],
    here: T.nightShift, card: 'done here todo todo todo soon soon', plan: [T.zero, T.fresh, T.upcoming, T.tower3], all: 2,
  },
  'release local': {
    rows: [T.tower, ALT_LISTED, T.staticSpecial, T.nightShift, T.recap, T.tower2, T.digest, T.shorts, SPIN, T.zero, T.archive, T.fresh, T.upcoming, T.tower3],
    here: T.nightShift, card: 'done done here done todo todo todo todo todo todo soon soon', plan: [T.digest, T.shorts, T.zero, T.archive, T.fresh, T.upcoming, T.tower3], all: 5,
  },
  // story order: the prequel film first, so it is where the rider is; extras follow the season they belong to
  'story express': {
    rows: [T.zero, T.tower, ALT_LISTED, T.tower2, SPIN, T.tower3],
    here: T.zero, card: 'here done todo soon', plan: [T.zero, T.tower3], all: 1,
  },
  'story rapid': {
    rows: [T.zero, T.tower, ALT_LISTED, T.tower2, T.nightShift, SPIN, T.fresh, T.upcoming, T.tower3],
    here: T.zero, card: 'here done todo todo todo soon soon', plan: [T.zero, T.fresh, T.upcoming, T.tower3], all: 2,
  },
  'story local': {
    rows: [T.zero, T.tower, ALT_LISTED, T.staticSpecial, T.recap, T.tower2, T.nightShift, T.digest, T.shorts, SPIN, T.archive, T.fresh, T.upcoming, T.tower3],
    here: T.zero, card: 'here done done done todo todo todo todo todo todo soon soon', plan: [T.zero, T.digest, T.shorts, T.archive, T.fresh, T.upcoming, T.tower3], all: 5,
  },
};
const DONE = [T.tower, T.staticSpecial, T.recap]; // ridden in full, where shown (Rewatching counts in full)
const TRANSFERS = '1 other version and 1 spin-off branch off this line. Look for the junctions along the track; each branch is its own line.';

// Opens the share card, reads what is on it (cards.mjs), and closes its preview again.
async function shareCard(page) {
  await page.locator('#card').click();
  // Chromium makes the card's PNG while the page is idle. When it isn't, as after stops were added and removed, that can
  // take 6.7 seconds (#102)
  await expect(page.locator('.share-dialog img[alt="Share card preview"]')).toBeVisible({ timeout: 15_000 });
  const { data, texts } = await lastCard(page);
  await page.locator('.share-dialog button[value="close"]').click();
  await expect(page.locator('.share-dialog')).toHaveCount(0);
  return {
    facts: data.facts.join('  ·  '), names: data.stops.map(s => s.name), states: data.stops.map(s => s.state).join(' '),
    progress: texts.find(({ t }) => t.includes(' ridden '))?.t ?? null, // as the card words it
  };
}

// What the page shows, as text.
const read = page => page.evaluate(() => {
  const text = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : null);
  const shown = sel => { const el = document.querySelector(sel); return el && !el.hidden ? el : null; };
  const status = li => [...li.querySelectorAll('.tag')].find(t => /\bs-[A-Z]+\b/.test(t.className));
  const stops = [...document.querySelectorAll('#stops > li.stop')], name = li => text(li.querySelector('.stop-link b'));
  const where = (pick, value) => Object.fromEntries(stops.filter(li => pick(li)).map(li => [name(li), value(li)]));
  return {
    name: text(document.querySelector('#name')),
    rows: [...document.querySelectorAll('#stops > li')].map(li => (li.classList.contains('junction')
      ? `↳ ${text(li.querySelector('.branch-kind'))}: ${text(li.querySelector('.branch-text b'))}${status(li) ? ` [${text(status(li))}]` : ''}`
      : li.classList.contains('stop') ? name(li) : text(li))),
    reasons: where(li => li.querySelector('.tag.role'), li => { const t = li.querySelector('.tag.role'); return `${t.classList.contains('skip') ? 'skip: ' : ''}${text(t)}`; }),
    soon: where(li => li.querySelector('.tag.soon'), li => text(li.querySelector('.tag.soon'))),
    listed: where(status, li => text(status(li))),
    here: stops.filter(li => li.classList.contains('here')).map(name),
    you: [...document.querySelectorAll('#stops .you')].length,
    done: stops.filter(li => li.classList.contains('done')).map(name),
    plan: stops.filter(li => li.querySelector('[data-plan]')).map(name),
    summary: [...document.querySelectorAll('#summary .stat')].map(s => `${text(s.querySelector('b'))} ${text(s.querySelector('span'))}`),
    guesses: text(document.querySelector('#summary .summary-note')),
    bar: !!shown('#progress')?.querySelector('.bar'),
    years: text(document.querySelector('#years')),
    note: text(document.querySelector('#svc-note')),
    skips: text(shown('#skips')?.querySelector('#skips-toggle')),
    added: stops.filter(li => li.classList.contains('added') && li.querySelector('.tag.added')).map(name),
    progress: text(shown('#progress')?.querySelector('p')),
    arrive: text(document.querySelector('#arrive')),
    planAll: text(shown('#plan-all')),
    transfers: shown('#transfers') ? text(document.querySelector('#transfer-list')) : null,
    capped: text(shown('#capped')),
    pressed: [...document.querySelectorAll('[data-view][aria-pressed="true"], [data-view]:checked')].map(b => b.dataset.value),
  };
});
const only = (map, names) => Object.fromEntries(Object.entries(map).filter(([k]) => names.includes(k)));
const titles = rows => rows.filter(r => !r.startsWith('↳'));

const saves = r => r.mutation;
async function open(signIn, world, account, query, { history = false } = {}) {
  const shows = addSignalTower(world.shows);
  if (history) riderHistory(world.accounts.rider, shows);
  const page = await signIn(account);
  await watchCards(page);
  await page.goto(`/line.html?${query}`);
  await settled(page);
  return page;
}
// Looking, switching and sharing never touch the list: nothing saved, and no save even asked for.
const nothingWritten = (world, guard) => { expect(world.writes).toEqual([]); expect(guard.requests('anilist', saves)).toEqual([]); };

for (const [view, line] of Object.entries(LINES)) {
  const [order, service] = view.split(' ');
  test(`${order} order on the ${service[0].toUpperCase() + service.slice(1)}: stops, reasons, junctions, progress, Planning and the share card agree`, async ({ signIn, world, guard }) => {
    const page = await open(signIn, world, 'rider', `id=${TOWER.tower}&order=${order}&stops=${service}`, { history: true });
    const stops = titles(line.rows);
    const got = await read(page);
    expect(got.name).toBe(T.tower);
    expect(got.pressed).toEqual([order, service]);
    expect(got.rows).toEqual(line.rows);
    expect(got.reasons).toEqual(only(REASON, stops));
    expect(got.soon).toEqual(only(SOON, stops));
    expect(got.listed).toEqual(only(LISTED, stops));
    expect(got.here).toEqual([line.here]);
    expect(got.you).toBe(1);
    expect(got.done).toEqual(stops.filter(s => DONE.includes(s)));
    expect(got.summary).toEqual(SUMMARY[service]);
    expect(got.guesses).toBe(GUESSES[service]);
    expect(got.years).toBe('Watch order, 2018 to 2027');
    expect(got.note).toBe(NOTE[service]);
    expect(got.skips).toBe(SKIPPED[service]);
    expect(got.added).toEqual([]);
    expect(got.progress).toBe(RIDDEN[service].progress);
    expect(got.arrive).toBe(RIDDEN[service].arrive);
    expect(got.plan).toEqual(line.plan);
    expect(got.planAll).toBe(`Add ${line.all} unwatched to Planning`);
    expect(got.transfers).toBe(TRANSFERS);
    expect(got.capped).toBeNull();

    const card = await shareCard(page);
    expect(card.facts).toBe(facts(SUMMARY[service], order));
    expect(card.names).toEqual(stops);
    expect(card.states).toBe(line.card);
    expect(card.progress).toBe(RIDDEN[service].card);
    nothingWritten(world, guard);
  });
}

test('an empty history: no progress or "You are here", every stop offered, Add all with the recap and without what isn\'t out', async ({ signIn, world, guard }) => {
  const page = await open(signIn, world, 'empty', `id=${TOWER.tower}&order=release&stops=local`);
  const rows = [T.tower, ALT, T.staticSpecial, T.nightShift, T.recap, T.tower2, T.digest, T.shorts, SPIN, T.zero, T.archive, T.fresh, T.upcoming, T.tower3];
  const got = await read(page);
  expect(got.rows).toEqual(rows);
  expect(got.listed).toEqual({});
  expect(got.here).toEqual([]);
  expect(got.you).toBe(0);
  expect(got.done).toEqual([]);
  expect(got.summary).toEqual(SUMMARY.local);
  expect(got.guesses).toBe(GUESSES.local);
  expect(got.progress).toBeNull();
  expect(got.arrive).toBe('At 3 a day you arrive on May 25, 2026, 13 days from now.'); // 38 episodes
  expect(got.plan).toEqual(titles(rows)); // Tower Recap, Signal Tower III and Relay Point too
  expect(got.planAll).toBe('Add 10 unwatched to Planning'); // Tower Recap, not Signal Tower III or Relay Point
  const card = await shareCard(page);
  expect(card.facts).toBe(facts(SUMMARY.local, 'release'));
  expect(card.states).toBe('todo todo todo todo todo todo todo todo todo todo soon soon');
  expect(card.progress).toBeNull();
  nothingWritten(world, guard);
});

test('a guest: the same line and totals, no progress and nothing to add', async ({ signIn, world, guard }) => {
  const page = await open(signIn, world, 'guest', `id=${TOWER.tower}&order=story&stops=express`);
  const got = await read(page);
  expect(got.rows).toEqual([T.zero, T.tower, ALT, T.tower2, SPIN, T.tower3]);
  expect(got.summary).toEqual(SUMMARY.express);
  expect(got.here).toEqual([]);
  expect(got.progress).toBeNull();
  expect(got.arrive).toBe('At 3 a day you arrive on May 21, 2026, 9 days from now.'); // 25 episodes
  expect(got.plan).toEqual([]);
  expect(got.planAll).toBeNull();
  const card = await shareCard(page);
  expect(card.states).toBe('todo todo todo soon');
  expect(card.progress).toBeNull();
  nothingWritten(world, guard);
});

test('missing runtimes: assumed lengths are counted (see the totals), and each stop says its length is a guess', async ({ signIn, world }) => {
  const page = await open(signIn, world, 'guest', `id=${TOWER.tower}&order=release&stops=local`);
  const meta = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#stops > li.stop')].map(li =>
    [li.querySelector('.stop-link b').textContent, li.querySelector('.meta').innerHTML.split('<i></i>')])));
  expect(meta[T.tower2]).toEqual(['TV', 'Winter 2020', '12 episodes', 'length unknown, assumed 24 min']); // no duration
  expect(meta[T.archive]).toEqual(['OVA', 'Winter 2023', '1 episode', 'length unknown, assumed 24 min']); // the same for an OVA
  expect(meta[T.zero]).toEqual(['Movie', 'Summer 2022', 'length unknown, assumed 100 min']); // no episodes or duration: one sitting of 100 minutes
  expect(meta[T.digest]).toEqual(['Movie', 'Spring 2021', '95 min']);
  expect(meta[T.tower3]).toEqual(['TV', 'Winter 2027']); // not out yet: nothing counted, so nothing guessed
  expect(meta[T.shorts]).toEqual(['ONA', 'Fall 2021', '6 × 8m']);
});

test('the line is the same from any stop, and switching order, service and pace only redraws it: nothing is written', async ({ signIn, world, guard }) => {
  const page = await open(signIn, world, 'rider', `id=${TOWER.nightShift}`, { history: true });
  let got = await read(page);
  expect(got.name).toBe(T.tower); // the most popular TV series names the line, not the stop it was opened from
  expect(got.pressed).toEqual(['release', 'rapid']); // what a link without a view gets
  expect(got.rows).toEqual(LINES['release rapid'].rows);

  await page.getByRole('button', { name: 'Story order' }).click();
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ id: String(TOWER.nightShift), order: 'story', stops: 'rapid' });
  expect((await read(page)).rows).toEqual(LINES['story rapid'].rows);
  await page.getByRole('radio', { name: 'Local' }).click();
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ id: String(TOWER.nightShift), order: 'story', stops: 'local' });
  got = await read(page);
  expect(got.rows).toEqual(LINES['story local'].rows);
  expect(got.pressed).toEqual(['story', 'local']);

  await page.locator('#perday').fill('6');
  await expect(page.locator('#perday-val')).toHaveText('6');
  expect((await read(page)).arrive).toBe('19 episodes left. At 6 a day you arrive on May 16, 2026, 4 days from now.');

  await page.locator('#share').click();
  await expect(page.locator('.toast')).toHaveText('Link copied. Send it to a friend who keeps asking.');
  expect(await page.evaluate(() => window.__test.clipboard)).toEqual([{ type: 'text/plain', text: page.url() }]);

  // the share card, previewed, saved and copied
  await page.locator('#card').click();
  await page.locator('.share-dialog [data-copy]').click();
  await expect(page.getByText('Image copied.')).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('.share-dialog [data-save]').click()]);
  expect(download.suggestedFilename()).toBe('signal-tower-watch-order.png');
  await page.locator('.share-dialog button[value="close"]').click();
  nothingWritten(world, guard);
});

test('Add all to Planning saves exactly the unlisted stops it counted: not the ones still under construction', async ({ signIn, world }) => {
  const page = await open(signIn, world, 'rider', `id=${TOWER.tower}&order=story&stops=rapid`, { history: true });
  await expect(page.locator('#plan-all')).toHaveText('Add 2 unwatched to Planning');
  await page.locator('#plan-all').click();
  await expect(page.locator('#plan-all')).toBeHidden();
  const added = [TOWER.zero, TOWER.fresh];
  expect([...world.writes].sort((a, b) => a.mediaId - b.mediaId)).toEqual(added.sort((a, b) => a - b).map(mediaId => ({ account: 'test_rider', mediaId, status: 'PLANNING' })));
  const got = await read(page);
  expect(got.listed).toEqual({ ...only(LISTED, titles(LINES['story rapid'].rows)), [T.zero]: 'Planning', [T.fresh]: 'Planning' });
  expect(got.plan, 'each one not out yet keeps its own + Planning').toEqual([T.upcoming, T.tower3]);
  expect(got.soon).toEqual(SOON);

  // its own button adds it, and the line still doesn't count it
  world.writes.length = 0;
  await page.locator('#stops li.stop').filter({ hasText: T.tower3 }).getByRole('button', { name: /Planning/ }).click();
  await expect.poll(() => world.writes).toEqual([{ account: 'test_rider', mediaId: TOWER.tower3, status: 'PLANNING' }]);
  await expect(page.locator('#stops li.stop').filter({ hasText: T.tower3 }).locator('.tag.s-PLANNING')).toHaveText('Planning');
  expect((await read(page)).summary).toEqual(SUMMARY.rapid);
});

test('a franchise too big to map stops at 120 stops, says so, and never asks for the rest', async ({ signIn, world, guard }) => {
  addHugeFranchise(world.shows, 130);
  const page = await signIn('guest');
  await page.goto(`/line.html?id=${HUB}&stops=local`);
  await settled(page);
  const got = await read(page);
  expect(got.capped).toBe('This franchise is huge. Showing the first 120 stops.');
  // 12 + 119 episodes, 3144 minutes, every length known: a floor, not an estimate
  expect(got.summary).toEqual(['120+ stops', 'at least 131 episodes', 'at least 2d 4h ride time']);
  expect(got.guesses).toBeNull();
  expect(got.arrive).toBe('At 3 a day you arrive no earlier than Jun 25, 2026, 44 days from now.');
  expect(got.rows[0]).toBe('Grand Junction');
  expect(got.rows.at(-1)).toBe('Grand Junction Platform 119');
  const late = Array.from({ length: 11 }, (_, i) => HUB_SIDE + 119 + i); // platforms 120 to 130
  expect(guard.requests('anilist', r => r.variables?.ids?.some(id => late.includes(id)))).toEqual([]);
  await page.getByRole('radio', { name: 'Express' }).click();
  // one stop shown, on a line that may have more past the first 120
  expect((await read(page)).summary).toEqual(['1+ stops', 'at least 12 episodes', 'at least 4h 48m ride time']);
  expect((await read(page)).note).toBe(NOTE.express);
  expect((await read(page)).skips).toBe('119 stops skipped');
});

test('a huge franchise with lengths missing: a floor of 120+ stops, the guesses noted, and no share of the line ridden', async ({ signIn, world, guard }) => {
  const hub = addHugeFranchise(world.shows, 130);
  for (const id of [HUB_SIDE, HUB_SIDE + 1]) world.shows.get(id).duration = null; // two platforms with no length
  putEntries(world.accounts.rider, [[hub, 'COMPLETED', 12]]);
  const page = await signIn('rider');
  await watchCards(page);
  await page.goto(`/line.html?id=${HUB}&stops=local`);
  await settled(page);
  const got = await read(page);
  expect(got.summary).toEqual(['120+ stops', 'at least 131 episodes', 'at least 2d 4h ride time']); // the same 24 minutes guessed
  expect(got.guesses).toBe("2 stops' lengths are estimated");
  expect(got.progress).toBe('test_rider: 4h 48m ridden of at least 2d 4h.'); // Grand Junction, whose length is known
  expect(got.bar).toBe(false);
  expect(got.arrive).toBe('At least 119 episodes left. At 3 a day you arrive no earlier than Jun 21, 2026, 40 days from now.');
  const meta = await page.locator('#stops li.stop').filter({ hasText: 'Grand Junction Platform 1' }).first().locator('.meta').innerHTML();
  expect(meta.split('<i></i>')).toEqual(['OVA', 'Spring 2016', '1 episode', 'length unknown, assumed 24 min']);
  const card = await shareCard(page);
  expect(card.facts).toBe('120+ stops  ·  at least 131 episodes  ·  at least 2d 4h ride time  ·  release order');
  expect(card.progress, 'no share of a line whose end is unknown').toBeNull();
  nothingWritten(world, guard);
});

test('an episode count AniList doesn\'t have, beside a stop still airing: the stop says so, and the totals and arrival are a floor', async ({ signIn, world, guard }) => {
  const shows = addSignalTower(world.shows);
  airSignalTower(shows, { out: 7, days: 2 });
  Object.assign(shows.archive, { status: 'RELEASING', episodes: null, endDate: { year: null, month: null, day: null } }); // on air, no total, no schedule
  riderHistory(world.accounts.rider, shows);
  const page = await signIn('rider');
  await watchCards(page);
  await page.goto(`/line.html?id=${TOWER.tower}&stops=local`);
  await settled(page);
  await expect(live(page)).toHaveText('7 of 12 out · Ep 8 in 2d 0h');
  const got = await read(page);
  // the Local less Archive Reel's 1 x 24: 37 episodes, 997 minutes; its length no longer counts, so 2 lengths are guessed
  expect(got.summary).toEqual(['10 stops +2 coming', 'at least 37 episodes', 'at least 16h 37m ride time']);
  expect(got.guesses).toBe("2 stops' lengths are estimated · 1 stop has no episode count");
  const meta = await page.locator('#stops li.stop').filter({ hasText: T.archive }).locator('.meta').innerHTML();
  expect(meta.split('<i></i>')).toEqual(['OVA', 'Winter 2023', 'episode count unknown']);
  expect(got.progress).toBe('test_rider: about 7h 36m ridden of at least 16h 37m.');
  expect(got.bar).toBe(false);
  // 18 left: 13 out (3 a day, 5 days) and Signal Tower II's last 5 still to air
  expect(got.arrive).toBe('At least 18 episodes left. At 3 a day you\'ll be caught up no earlier than May 17, 2026, 5 days from now. At least 5 episodes are still to air, one a week.');
  const card = await shareCard(page);
  expect(card.facts).toBe('10 stops (+2 coming)  ·  at least 37 episodes  ·  at least 16h 37m ride time  ·  release order');
  expect(card.progress).toBeNull();
  nothingWritten(world, guard);
});

test('a line of one stop says "1 stop"', async ({ signIn, world, guard }) => {
  const page = await signIn('rider');
  await watchCards(page);
  await page.goto(`/line.html?id=${ID.harbor}`);
  await settled(page);
  const got = await read(page);
  expect(got.summary).toEqual(['1 stop', '12 episodes', '4h 48m ride time']);
  expect(got.guesses).toBeNull();
  expect(got.progress).toBe('test_rider: 33% of the line ridden (1h 36m).'); // Watching 4 of 12, every length known
  expect(got.bar).toBe(true);
  const card = await shareCard(page);
  expect(card.facts).toBe('1 stop  ·  12 episodes  ·  4h 48m ride time  ·  release order');
  expect(card.progress).toBe('test_rider has ridden 33% of the line');

  nothingWritten(world, guard);
});

test('a line with nothing out yet has no ride time, not 0%, and no arrival', async ({ signIn, world, guard }) => {
  // the show before it is out: on the rider's list, counted for nothing
  Object.assign(world.shows.get(ID.harbor), { status: 'NOT_YET_RELEASED', endDate: { year: null, month: null, day: null } });
  const page = await signIn('rider');
  await page.goto(`/line.html?id=${ID.harbor}`);
  await settled(page);
  const got = await read(page);
  expect(got.summary).toEqual(['0 stops +1 coming', '0 episodes', '0m ride time']);
  expect(got.progress).toBe('test_rider: no ride time yet.');
  expect(got.bar).toBe(false);
  expect(got.arrive, 'nothing out is nothing ridden').toBe('');
  nothingWritten(world, guard);
});

// The view a link asks for, as the address keeps it: a value the page doesn't know becomes the one it draws instead
// (release order, the Rapid), stops=all from old links is the Local, and a view the link didn't ask for stays out.
const params = page => Object.fromEntries(new URL(page.url()).searchParams);
// The line on screen, what the address says, and that Copy link and a reload both give exactly that again.
async function keeps(page, { order, service, address }) {
  const view = `${order} ${service}`, want = { ...only(LINES[view], ['rows']), pressed: [order, service] };
  const drawn = async () => { const got = await read(page); return { rows: got.rows, pressed: got.pressed }; };
  expect(await drawn()).toEqual(want);
  expect(params(page)).toEqual(address);
  await page.evaluate(() => { window.__test.clipboard.length = 0; });
  await page.locator('#share').click();
  await expect(page.locator('.toast')).toHaveText('Link copied. Send it to a friend who keeps asking.');
  const copied = await page.evaluate(() => window.__test.clipboard);
  expect(copied).toEqual([{ type: 'text/plain', text: page.url() }]);
  await page.reload();
  await settled(page);
  expect(await drawn()).toEqual(want);
  expect(params(page)).toEqual(address);
}

test('a search link keeps the order and service it draws when the address becomes ?id=: reload and Copy link get the same line', async ({ signIn, world, guard }) => {
  riderHistory(world.accounts.rider, addSignalTower(world.shows));
  const page = await signIn('rider');
  // the line is still being read after the series is found: the address already says what will be drawn
  const crawl = world.hold('anilist', { match: r => r.variables?.ids?.includes(TOWER.tower), times: 1 });
  await page.goto(`/line.html?q=${encodeURIComponent('Signal Tower')}&order=story&stops=local`);
  await crawl.arrived();
  await expect.poll(() => params(page)).toEqual({ id: String(TOWER.tower), order: 'story', stops: 'local' });
  crawl.release();
  await settled(page);
  await keeps(page, { order: 'story', service: 'local', address: { id: String(TOWER.tower), order: 'story', stops: 'local' } });
  nothingWritten(world, guard);
});

const LINKS = [
  // [what the link asks, the view drawn, the address it settles on]
  ['q=Signal%20Tower', 'release rapid', {}], // a link without a view stays one
  ['q=Signal%20Tower&stops=express', 'release express', { stops: 'express' }], // only what it asked for
  ['q=Signal%20Tower&order=story', 'story rapid', { order: 'story' }],
  ['q=Signal%20Tower&stops=all', 'release local', { stops: 'local' }], // old links said all
  ['q=Signal%20Tower&order=sideways&stops=everything', 'release rapid', { order: 'release', stops: 'rapid' }],
  ['q=Signal%20Tower&order=Story&stops=LOCAL', 'release rapid', { order: 'release', stops: 'rapid' }], // values are exact
  [`id=${TOWER.tower}&order=story&stops=nope`, 'story rapid', { order: 'story', stops: 'rapid' }], // the valid one stays
  [`id=${TOWER.tower}&order=&stops=all`, 'release local', { order: 'release', stops: 'local' }],
  [`id=${TOWER.tower}&order=1&stops=`, 'release rapid', { order: 'release', stops: 'rapid' }],
];
for (const [link, view, address] of LINKS) {
  test(`line.html?${decodeURIComponent(link)} draws ${view} and keeps it in the address, a reload and Copy link`, async ({ signIn, world, guard }) => {
    const page = await open(signIn, world, 'rider', link, { history: true });
    const [order, service] = view.split(' ');
    await keeps(page, { order, service, address: { id: String(TOWER.tower), ...address } });
    // the buttons go on from there, and write both
    await page.getByRole('radio', { name: 'Express' }).click();
    expect(params(page)).toEqual({ id: String(TOWER.tower), order, stops: 'express' });
    expect((await read(page)).pressed).toEqual([order, 'express']);
    nothingWritten(world, guard);
  });
}

// ---- the stops a service skips, and adding them back --------------------------------------------------------------
// Express skips eight stops. Each says what kind of stop it is and how many lists it is on, never what happens in it.
const EXPRESS_SKIPS = [
  [T.staticSpecial, 'Special · 2018', 'A side story on 3% as many lists as the main show, so most riders skip it.'],
  [T.nightShift, 'OVA · 2019', 'A side story on 40% as many lists as the main show. Express keeps to the main story.'],
  [T.recap, 'Special · 2019', 'A recap of earlier episodes.'],
  [T.digest, 'Movie · 2021', 'Linked to the main story, but on only 4% as many lists as the main show.'],
  [T.shorts, 'ONA · 2021', 'A short extra, 8 minutes an episode.'],
  [T.archive, 'OVA · 2023', 'A side story with no list count to judge it by.'],
  [T.fresh, 'Movie · 2026', 'A new side story: too early to tell how many fans watch it.'],
  [T.upcoming, 'ONA · 2026', 'A side story that isn\'t out yet.'],
];
// The list as it reads: each stop, its format and year, why it is skipped, and what its button says to a screen reader.
const skipList = page => page.locator('#skip-list > li').evaluateAll(items => items.map(li => {
  const text = el => el?.textContent.replace(/\s+/g, ' ').trim();
  return [text(li.querySelector('b')), text(li.querySelector('small')), text(li.querySelector('.skip-why')), li.querySelector('button').getAttribute('aria-label')];
}));
const focused = page => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent.replace(/\s+/g, ' ').trim());
// What the page asked for since `from`, pictures aside: a stop added back brings its cover, and the page growing or
// shrinking lets covers lower down load (they wait until they're near the screen). Nothing else, to any service.
const sentSince = (guard, from) => guard.log.slice(from).filter(e => e.kind !== 'app' && e.service !== 'images');
const settings = page => page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));

test('the skipped stops open and close by mouse and keyboard, say why without the story, and looking asks for nothing', async ({ signIn, world, guard, browserName }) => {
  const page = await open(signIn, world, 'rider', `id=${TOWER.tower}&stops=express`, { history: true });
  const toggle = page.locator('#skips-toggle'), panel = page.locator('#skip-panel');
  await expect(page.getByRole('button', { name: '8 stops skipped', expanded: false })).toBeVisible();
  const from = guard.log.length, stored = await settings(page);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toHaveAttribute('aria-controls', 'skip-panel');
  await expect(panel).toBeHidden();

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(panel).toBeVisible();
  await expect(page.locator('#skip-intro')).toHaveText('Add any of them to this route and stay on the Express. Your list and settings don\'t change.');
  expect(await skipList(page)).toEqual(EXPRESS_SKIPS.map(([name, meta, why]) => [name, meta, why, `Add ${name} to this route`]));
  await expect(page.locator('#skips-reset')).toBeHidden(); // nothing added yet
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(panel).toBeHidden();
  expect(sentSince(guard, from), 'opening and closing it ask nothing (covers further down may load as the page grows)').toEqual([]);

  // the keyboard alone: Enter and Space open and close it, Tab reaches the first stop's button
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Space');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Enter');
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab'); // WebKit on a Mac tabs to buttons with Option held
  expect(await focused(page)).toBe(`Add ${T.staticSpecial} to this route`);
  await page.keyboard.press('Enter');
  expect(await focused(page), 'the keyboard stays on the same stop').toBe(`Remove ${T.staticSpecial} from this route`);
  await expect(page.locator('#skips-said')).toHaveText(`${T.staticSpecial} added to this route. 4 stops, 26 episodes, about 11h 40m ride time.`);
  await expect(toggle).toHaveText('7 stops skipped, 1 added back');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Enter');
  expect(await focused(page)).toBe(`Add ${T.staticSpecial} to this route`);
  await expect(page.locator('#skips-said')).toHaveText(`${T.staticSpecial} taken off this route. 3 stops, 25 episodes, about 11h 16m ride time.`);
  await expect(page.getByRole('button', { name: '8 stops skipped', expanded: true })).toBeVisible();

  expect(sentSince(guard, from)).toEqual([]);
  expect(await settings(page), 'no setting changes').toBe(stored);
  nothingWritten(world, guard);
});

// Express + Night Shift (Planning, 2 x 30) + Tower Recap (Completed, 1 x 24, counted once it's added back):
// 5 stops (+1 coming), 25 + 2 + 1 = 28 episodes, 676 + 60 + 24 = 760 minutes = 12h 40m, 408 + 24 = 432 ridden = 7h 12m, 57%, 10 left
const EXPRESS_PLUS = {
  rows: [T.tower, ALT_LISTED, T.nightShift, T.recap, T.tower2, SPIN, T.zero, T.tower3],
  summary: ['5 stops +1 coming', '28 episodes', 'about 12h 40m ride time'],
  progress: 'test_rider: about 57% of the line ridden (about 7h 12m).',
  arrive: '10 episodes left. At 3 a day you arrive on May 16, 2026, 4 days from now.',
};
test('stops added back join the route on the same service: totals, arrival, progress, Planning and the share card count them, and each can go again', async ({ signIn, world, guard }) => {
  const page = await open(signIn, world, 'rider', `id=${TOWER.tower}&stops=express`, { history: true });
  const from = guard.log.length, stored = await settings(page);
  await page.getByRole('button', { name: '8 stops skipped' }).click();
  await page.getByRole('button', { name: `Add ${T.nightShift} to this route` }).click();
  await page.getByRole('button', { name: `Add ${T.recap} to this route` }).click();

  const got = await read(page);
  expect(got.pressed).toEqual(['release', 'express']);
  expect(got.rows).toEqual(EXPRESS_PLUS.rows);
  expect(got.added).toEqual([T.nightShift, T.recap]);
  expect(got.reasons).toEqual(only(REASON, [T.nightShift, T.recap]));
  expect(got.listed).toEqual(only(LISTED, titles(EXPRESS_PLUS.rows)));
  expect(got.here).toEqual([T.nightShift]);
  expect(got.done).toEqual([T.tower, T.recap]);
  expect(got.summary).toEqual(EXPRESS_PLUS.summary);
  expect(got.progress).toBe(EXPRESS_PLUS.progress);
  expect(got.arrive).toBe(EXPRESS_PLUS.arrive);
  expect(got.plan).toEqual([T.zero, T.tower3]); // both added stops are on the rider's list already
  expect(got.planAll).toBe('Add 1 unwatched to Planning'); // Signal Tower III isn't out
  await expect(page.locator('#skips-said')).toHaveText(`${T.recap} added to this route. 5 stops, 28 episodes, about 12h 40m ride time.`);
  expect(got.note).toBe(NOTE.express);
  expect(got.skips).toBe('6 stops skipped, 2 added back');
  expect(params(page)).toEqual({ id: String(TOWER.tower), stops: 'express', add: `${TOWER.nightShift},${TOWER.recap}` });
  expect((await skipList(page)).filter(([, , , label]) => label.startsWith('Remove')).map(([name]) => name)).toEqual([T.nightShift, T.recap]);

  const card = await shareCard(page);
  expect(card.names).toEqual(titles(EXPRESS_PLUS.rows));
  expect(card.states).toBe('done here done todo todo soon');
  expect(card.facts).toBe(facts(EXPRESS_PLUS.summary, 'release'));
  expect(card.progress).toBe('test_rider has ridden about 57% of the line');

  // off the line again, from its own row: the keyboard moves to the stop that took its place
  await page.locator('#stops').getByRole('button', { name: `Remove ${T.recap} from this route` }).click();
  expect((await read(page)).rows).toEqual([T.tower, ALT_LISTED, T.nightShift, T.tower2, SPIN, T.zero, T.tower3]);
  expect(await page.evaluate(() => document.activeElement?.closest('li.stop')?.querySelector('.stop-link b')?.textContent)).toBe(T.tower2);
  expect(params(page)).toEqual({ id: String(TOWER.tower), stops: 'express', add: String(TOWER.nightShift) });

  // and back to the plain service in one go
  await page.getByRole('button', { name: 'Back to plain Express' }).click();
  const plain = await read(page);
  expect(plain.rows).toEqual(LINES['release express'].rows);
  expect(plain.summary).toEqual(SUMMARY.express);
  expect(plain.progress).toBe(RIDDEN.express.progress);
  expect(plain.added).toEqual([]);
  expect(plain.skips).toBe('8 stops skipped');
  expect(params(page)).toEqual({ id: String(TOWER.tower), stops: 'express' });
  expect(await focused(page)).toBe('8 stops skipped');
  await expect(page.locator('#skips-reset')).toBeHidden();
  expect((await shareCard(page)).states).toBe(LINES['release express'].card);

  expect(sentSince(guard, from), 'adding and removing ask nothing: only the added stops\' pictures load').toEqual([]);
  expect(await settings(page)).toBe(stored);
  nothingWritten(world, guard);
});

test('stops added back live in the address: odd values go, and a reload, Copy link and the history keep the rest', async ({ signIn, world, guard }) => {
  const page = await open(signIn, world, 'rider', `id=${TOWER.tower}&stops=express&add=${TOWER.recap},${TOWER.nightShift},${TOWER.nightShift},abc,424242,${TOWER.tower},${TOWER.alt},,-1`, { history: true });
  const stored = await settings(page);
  const address = { id: String(TOWER.tower), stops: 'express', add: `${TOWER.nightShift},${TOWER.recap}` };
  const drawn = async () => { const got = await read(page); return { rows: got.rows, summary: got.summary, skips: got.skips }; };
  const want = { rows: EXPRESS_PLUS.rows, summary: EXPRESS_PLUS.summary, skips: '6 stops skipped, 2 added back' };
  expect(await drawn()).toEqual(want);
  expect(params(page), 'a stop Express rides anyway, a transfer, an unknown id and what isn\'t one are dropped').toEqual(address);

  await page.locator('#share').click();
  await expect(page.locator('.toast')).toHaveText('Link copied. Send it to a friend who keeps asking.');
  expect(await page.evaluate(() => window.__test.clipboard)).toEqual([{ type: 'text/plain', text: page.url() }]);
  await page.reload();
  await settled(page);
  expect(await drawn()).toEqual(want);
  expect(params(page)).toEqual(address);
  await page.goto('/packs/shadow-play/favicon.svg');
  await page.goBack();
  await settled(page);
  expect(await drawn(), 'Back comes to the same route').toEqual(want);

  // another order keeps them; another service keeps those it still skips; Local skips none
  await page.getByRole('button', { name: 'Story order' }).click();
  expect(params(page)).toEqual({ ...address, order: 'story' });
  expect((await read(page)).rows).toEqual([T.zero, T.tower, ALT_LISTED, T.recap, T.tower2, T.nightShift, SPIN, T.tower3]);
  await page.getByRole('radio', { name: 'Rapid' }).click();
  expect(params(page), 'the Rapid rides Night Shift anyway').toEqual({ id: String(TOWER.tower), stops: 'rapid', order: 'story', add: String(TOWER.recap) });
  expect((await read(page)).skips).toBe('4 stops skipped, 1 added back');
  await page.getByRole('radio', { name: 'Local' }).click();
  expect(params(page)).toEqual({ id: String(TOWER.tower), stops: 'local', order: 'story' });
  expect((await read(page)).skips).toBeNull();
  await page.getByRole('radio', { name: 'Express' }).click();
  expect((await read(page)).skips).toBe('8 stops skipped');
  expect(params(page)).toEqual({ id: String(TOWER.tower), stops: 'express', order: 'story' });
  expect(await settings(page), 'no default changes, whatever the link said').toBe(stored);
  nothingWritten(world, guard);
});

test('a search link keeps its stops added back when the address becomes ?id=, and a guest\'s card shows no progress', async ({ signIn, world, guard }) => {
  addSignalTower(world.shows);
  const page = await signIn('guest');
  await watchCards(page);
  await page.goto(`/line.html?q=${encodeURIComponent('Signal Tower')}&stops=express&add=${TOWER.fresh}`);
  await settled(page);
  expect(params(page)).toEqual({ id: String(TOWER.tower), stops: 'express', add: String(TOWER.fresh) });
  const got = await read(page);
  expect(got.added).toEqual([T.fresh]);
  expect(got.summary).toEqual(['4 stops +1 coming', '26 episodes', 'about 12h 26m ride time']); // + 1 x 70
  expect(got.plan).toEqual([]);
  const card = await shareCard(page);
  expect(card.names).toEqual([T.tower, T.tower2, T.zero, T.fresh, T.tower3]);
  expect(card.states).toBe('todo todo todo todo soon');
  expect(card.progress).toBeNull();
  nothingWritten(world, guard);
});

test('Add all to Planning offers the stops added back that are out, and still checks the list when it saves', async ({ signIn, world }) => {
  const page = await open(signIn, world, 'rider', `id=${TOWER.tower}&stops=express&add=${TOWER.archive},${TOWER.upcoming},${TOWER.fresh}`, { history: true });
  await expect(page.locator('#plan-all')).toHaveText('Add 3 unwatched to Planning'); // Zero, Archive Reel and Last Transmission; Relay Point isn't out
  // meanwhile another device puts Archive Reel on the list: the fresh check at saving finds it, so it isn't added again
  putEntries(world.accounts.rider, [[world.shows.get(TOWER.archive), 'CURRENT', 0]]);
  await page.locator('#plan-all').click();
  await expect(page.locator('#plan-all')).toBeHidden();
  expect([...world.writes].sort((a, b) => a.mediaId - b.mediaId)).toEqual([TOWER.zero, TOWER.fresh].map(mediaId => ({ account: 'test_rider', mediaId, status: 'PLANNING' })));
  expect(params(page)).toEqual({ id: String(TOWER.tower), stops: 'express', add: `${TOWER.archive},${TOWER.upcoming},${TOWER.fresh}` });
});

// ---- a stop still airing --------------------------------------------------------------------------------------------
// Signal Tower II on air (airSignalTower): 7 of 12 out, episode 8 in 2 days, then one a week. Its whole length stays in
// the totals; the arrival is when the rider has seen what is out, at their pace, and says how many are still to air.
const live = page => page.locator('#stops li.stop').filter({ hasText: T.tower2 }).locator('.tag.live');
const airing = async (signIn, world, account, query, { list } = {}) => {
  const shows = addSignalTower(world.shows);
  airSignalTower(shows, { out: 7, days: 2 });
  riderHistory(world.accounts.rider, shows);
  if (list) putEntries(world.accounts.rider, list(shows));
  const page = await signIn(account);
  await watchCards(page);
  await page.goto(`/line.html?${query}`);
  await settled(page);
  return page;
};

for (const order of ['release', 'story']) {
  test(`a stop still airing, ${order} order: how many are out, and arrival when the rider is caught up, with the rest still to air`, async ({ signIn, world, guard }) => {
    const page = await airing(signIn, world, 'rider', `id=${TOWER.tower}&order=${order}&stops=express`);
    await expect(live(page)).toHaveText('7 of 12 out · Ep 8 in 2d 0h');
    const got = await read(page);
    expect(got.summary).toEqual(SUMMARY.express); // the whole season, the episodes still to air included
    expect(got.progress).toBe(RIDDEN.express.progress);
    expect(got.listed[T.tower2]).toBe('Watching 5/12');
    expect(got.here).toEqual([order === 'story' ? T.zero : T.tower2]);
    // 8 left: 2 of Signal Tower II's out and Zero, 3 at 3 a day; its last 5 are still to air
    expect(got.arrive).toBe('8 episodes left. At 3 a day you\'ll be caught up on May 13, 2026, 1 day from now. 5 episodes are still to air, one a week.');
    const card = await shareCard(page);
    expect(card.facts).toBe(facts(SUMMARY.express, order));
    nothingWritten(world, guard);
  });
}

test('a stop still airing, for a guest who hasn\'t started: arrival counts the episodes out', async ({ signIn, world }) => {
  const guest = await airing(signIn, world, 'guest', `id=${TOWER.tower}&stops=express`);
  await expect(live(guest)).toHaveText('7 of 12 out · Ep 8 in 2d 0h');
  // 25 episodes: 20 out, 7 days at 3 a day, 5 still to air
  expect((await read(guest)).arrive).toBe('At 3 a day you\'ll be caught up on May 19, 2026, 7 days from now. 5 episodes are still to air, one a week.');
});

test('a stop still airing, for a rider caught up with everything out: waiting there for the next episode', async ({ signIn, world }) => {
  const rider = await airing(signIn, world, 'rider', `id=${TOWER.tower}&stops=express`, { list: s => [[s.tower2, 'CURRENT', 7], [s.zero, 'COMPLETED', 1]] });
  const got = await read(rider);
  expect(got.arrive).toBe('You\'re caught up. 5 episodes are still to air, one a week.');
  expect(got.here, 'waiting at the stop on air').toEqual([T.tower2]);
  expect(got.listed[T.tower2]).toBe('Watching 7/12');
  expect(got.progress).toBe('test_rider: about 82% of the line ridden (about 9h 16m).'); // 556 of 676 minutes
});

test('two stops still airing, with the Local\'s recap: each says how many are out, and arrival counts both', async ({ signIn, world }) => {
  const shows = addSignalTower(world.shows);
  airSignalTower(shows, { out: 7, days: 2 });
  // Tower Shorts on air too: 3 of 6 out, episode 4 in 5 days
  const sec = Date.UTC(2026, 4, 12, 10) / 1000;
  Object.assign(shows.shorts, { status: 'RELEASING', airing: [4, 5, 6].map((episode, i) => ({ episode, airingAt: sec + (5 + i * 7) * 86400 })) });
  const page = await signIn('guest');
  await page.goto(`/line.html?id=${TOWER.tower}&stops=local`);
  await settled(page);
  await expect(live(page)).toHaveText('7 of 12 out · Ep 8 in 2d 0h');
  await expect(page.locator('#stops li.stop').filter({ hasText: T.shorts }).locator('.tag.live')).toHaveText('3 of 6 out · Ep 4 in 5d 0h');
  const got = await read(page);
  expect(got.summary).toEqual(SUMMARY.local); // Tower Recap counted, both seasons in full
  // 38 episodes: 5 + 3 still to air, 30 out, 10 days at 3 a day
  expect(got.arrive).toBe('At 3 a day you\'ll be caught up on May 22, 2026, 10 days from now. 8 episodes are still to air on 2 stops, one a week on each.');
});

// Night Ferry on the Express is 12 + 12 + 2 episodes, every one of them out and seen; its finale is where the cases differ.
// 100%, the sentence, the "Journey complete" panel and the card's 100% go together: all of them, or none.
for (const [what, finale, entry, ends] of [
  ['another episode scheduled and no total on AniList', { status: 'RELEASING', episodes: null, airing: 3 }, 'CURRENT', false],
  ['another episode scheduled past AniList\'s total', { status: 'RELEASING', episodes: 2, airing: 3 }, 'CURRENT', false],
  ['the last episode out and seen', {}, 'COMPLETED', true],
]) {
  test(`every episode out seen, ${what}: the page, its panel and the share card agree on whether the line is finished`, async ({ signIn, world }) => {
    const s = addNightFerry(world.shows), { airing: episode, ...over } = finale;
    Object.assign(s.finale, over, episode && { airing: [{ episode, airingAt: Date.UTC(2026, 4, 14, 10) / 1000 }] });
    putEntries(world.accounts.rider, [[s.ferry, 'COMPLETED', 12], [s.ferry2, 'COMPLETED', 12], [s.finale, entry, 2]]);
    const page = await signIn('rider');
    await watchCards(page);
    await page.goto(`/line.html?id=${s.ferry.id}&stops=express`);
    await settled(page);
    const got = await read(page), pct = ends ? 100 : 99; // 12 x 24 + 12 x 24 + 2 x 60 = 696 minutes, all ridden
    expect.soft(got.progress).toBe(`test_rider: ${pct}% of the line ridden (11h 36m).`);
    expect.soft(await page.locator('#progress .bar i').evaluate(i => i.style.width)).toBe(`${pct}%`);
    expect.soft(got.arrive).toBe(ends ? 'You have ridden the whole line. Nice.' : 'You\'re caught up. More of this line is still to come.');
    await expect.soft(page.getByRole('region', { name: 'Journey complete' })).toHaveCount(ends ? 1 : 0);
    expect.soft((await shareCard(page)).progress).toBe(`test_rider has ridden ${pct}% of the line`);
  });
}

// #90: the finale is on air past AniList's total, or without one: episode 15 in 2 days, so 14 are out. The line counts
// those: 12 + 12 + 14 episodes, 12 x 24 + 12 x 24 + 14 x 60 = 1416 minutes, and nobody arrives while it goes on.
for (const [what, total, seen, want] of [
  ['A: total 12, 12 seen', 12, 12, { left: 2, day: 'May 13, 2026, 1 day', ridden: '92% of the line ridden (21h 36m)', card: '92%' }],
  ['B: total 12, 6 seen', 12, 6, { left: 8, day: 'May 15, 2026, 3 days', ridden: '66% of the line ridden (15h 36m)', card: '66%' }],
  ['B: no total, 6 seen', null, 6, { left: 8, day: 'May 15, 2026, 3 days', ridden: '66% of the line ridden (15h 36m)', card: '66%' }],
]) {
  test(`episode 15 next, ${what}: every episode out counts, "You are here" is there, and arrival is when the rider is caught up`, async ({ signIn, world, guard }) => {
    const s = addNightFerry(world.shows);
    Object.assign(s.finale, { status: 'RELEASING', episodes: total, airing: [{ episode: 15, airingAt: Date.UTC(2026, 4, 14, 10) / 1000 }] });
    putEntries(world.accounts.rider, [[s.ferry, 'COMPLETED', 12], [s.ferry2, 'COMPLETED', 12], [s.finale, 'CURRENT', seen]]);
    const page = await signIn('rider');
    await watchCards(page);
    await page.goto(`/line.html?id=${s.ferry.id}&stops=express`);
    await settled(page);
    const got = await read(page), name = 'Night Ferry: Last Light';
    expect(got.summary).toEqual(['3 stops', '38 episodes', '23h 36m ride time']);
    expect(got.arrive).toBe(`${want.left} episodes left. At 3 a day you'll be caught up on ${want.day} from now. More of this line is still to come.`);
    expect(got.here).toEqual([name]);
    expect(got.done).not.toContain(name);
    expect(got.listed[name]).toBe(`Watching ${seen}/14`);
    await expect(page.locator('#stops li.stop').filter({ hasText: name }).locator('.tag.live')).toHaveText('Ep 15 in 2d 0h');
    expect(got.progress).toBe(`test_rider: ${want.ridden}.`);
    await expect(page.getByRole('region', { name: 'Journey complete' })).toHaveCount(0);
    const card = await shareCard(page);
    expect(card.facts).toBe('3 stops  ·  38 episodes  ·  23h 36m ride time  ·  release order');
    expect(card.states).toBe('done done here');
    expect(card.progress).toBe(`test_rider has ridden ${want.card} of the line`);
    nothingWritten(world, guard);
  });
}

for (const status of ['FINISHED', 'CANCELLED']) {
  test(`${status}, with no total and an episode still on its schedule: the rider arrives, and nothing more is promised`, async ({ signIn, world }) => {
    const s = addNightFerry(world.shows);
    Object.assign(s.finale, { status, episodes: null, airing: [{ episode: 15, airingAt: Date.UTC(2026, 4, 14, 10) / 1000 }] });
    putEntries(world.accounts.rider, [[s.ferry, 'COMPLETED', 12], [s.ferry2, 'COMPLETED', 12], [s.finale, 'CURRENT', 6]]);
    const page = await signIn('rider');
    await page.goto(`/line.html?id=${s.ferry.id}&stops=express`);
    await settled(page);
    expect((await read(page)).arrive).toBe('8 episodes left. At 3 a day you arrive on May 15, 2026, 3 days from now.');
  });
}

test('a stop with episodes still to air beside one that airs on without a total: at least that many are still to air', async ({ signIn, world }) => {
  const s = addNightFerry(world.shows), onAir = episode => ({ status: 'RELEASING', airing: [{ episode, airingAt: Date.UTC(2026, 4, 14, 10) / 1000 }] });
  Object.assign(s.ferry2, onAir(8)); // 7 of 12 out
  Object.assign(s.finale, onAir(15), { episodes: null });
  const page = await signIn('guest');
  await page.goto(`/line.html?id=${s.ferry.id}&stops=express`);
  await settled(page);
  // 38 episodes: 5 of Night Ferry II's still to air, 33 out, 11 days at 3 a day
  expect((await read(page)).arrive).toBe('At 3 a day you\'ll be caught up on May 23, 2026, 11 days from now. At least 5 episodes are still to air, one a week.');
});

// Narrow phones: the list open with a stop added still fits, and every control in it can be reached.
for (const width of [320, 360, 390]) {
  test(`at ${width} px the list of skipped stops fits the screen, open and with a stop added`, async ({ signIn, world }) => {
    const page = await open(signIn, world, 'rider', `id=${TOWER.tower}&stops=express&add=${TOWER.nightShift}`, { history: true });
    await page.setViewportSize({ width, height: 800 });
    await page.getByRole('button', { name: '7 stops skipped, 1 added back' }).click();
    const overflow = await page.evaluate(() => {
      const wide = el => { const r = el.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth + .5; };
      return {
        page: document.documentElement.scrollWidth - innerWidth,
        out: [...document.querySelectorAll('.planner .skips *, #stops li.stop.added *')].filter(wide).map(el => el.outerHTML.slice(0, 80)),
      };
    });
    expect(overflow).toEqual({ page: 0, out: [] });
    const controls = [page.locator('#skip-list').getByRole('button', { name: `Remove ${T.nightShift} from this route` }), page.getByRole('button', { name: `Add ${T.upcoming} to this route` }),
      page.getByRole('button', { name: 'Back to plain Express' }), page.locator('#stops').getByRole('button', { name: `Remove ${T.nightShift} from this route` })];
    for (const control of controls) {
      await control.scrollIntoViewIfNeeded();
      await expect(control).toBeInViewport({ ratio: 1 });
    }
  });
}

// A phone at 320 px: every service's line fits without scrolling sideways, even with a stop whose title is one long word
// and with reason tags as long as Signal Tower's ("Inferred compilation; lists vs main show: 4%").
const LONG = 'Signal Tower: Übertragungsunterbrechungsprotokoll';
for (const service of ['rapid', 'local']) {
  test(`at 320 px the ${service === 'rapid' ? 'Rapid' : 'Local'} line fits, long titles and reasons included`, async ({ signIn, world }) => {
    const shows = addSignalTower(world.shows);
    shows.nightShift.title = { ...shows.nightShift.title, english: LONG, romaji: LONG };
    riderHistory(world.accounts.rider, shows);
    const page = await signIn('rider');
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(`/line.html?id=${TOWER.tower}&stops=${service}`);
    await settled(page);
    expect((await read(page)).rows).toContain(LONG);
    const overflow = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth - innerWidth,
      out: [...document.querySelectorAll('#stops *')].filter(el => el.getBoundingClientRect().right > innerWidth + .5).map(el => el.textContent.replace(/\s+/g, ' ').trim().slice(0, 50)),
    }));
    expect(overflow).toEqual({ page: 0, out: [] });
  });
}

test('the stops are tier chips: one radio group, the arrow keys move along it, and the chosen one is checked', async ({ signIn, world }) => {
  const page = await open(signIn, world, 'guest', `id=${TOWER.tower}&order=release&stops=rapid`);
  const group = page.getByRole('radiogroup', { name: 'Stops' });
  await expect(group.getByRole('radio')).toHaveCount(3);
  await expect(group.getByRole('radio', { name: 'Rapid' })).toBeChecked();
  await group.getByRole('radio', { name: 'Rapid' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(group.getByRole('radio', { name: 'Local' })).toBeChecked();
  expect(params(page).stops).toBe('local');
  await expect(page.locator('#svc-note')).toContainText('Local');
  const box = await page.locator('.tier-local').boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  const local = page.locator('.tier-local span'), express = page.locator('.tier-express span');
  await expect(local).toHaveCSS('background-color', 'rgb(0, 166, 80)');
  await expect(local).toHaveCSS('color', 'rgb(8, 16, 42)');
  expect(await local.evaluate(s => getComputedStyle(s, '::before').content)).toBe('"✓"');
  await expect(express).toHaveCSS('border-top-color', 'rgb(155, 124, 182)');
  await expect(express).toHaveCSS('border-top-width', '2px');
  await expect(express).toHaveCSS('font-size', '14px');
  await expect(express).toHaveCSS('font-weight', '700');
  await expect(express).toHaveCSS('background-color', 'rgb(28, 35, 70)'); // not chosen: the tunnel behind it
});
