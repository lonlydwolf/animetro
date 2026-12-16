// The line page (line.html) as it draws a watch order today, on Signal Tower (tests/support/watch-order.mjs): a franchise
// whose release and story orders differ and whose Express, Rapid and Local lines each have stops of their own. It pins
// what the page shows now, ahead of moving its arithmetic out of the page, and is not a wish list: a number here that
// looks odd is what the page says, and the notes say so. Every number is worked out by hand from the fixture's table:
//
//   counted stop (recaps never count)  eps  min each  minutes   on the rider's list (riderHistory)   ridden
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
//   * AniList left it out; the page assumes 1 episode for a movie, 100 minutes for a movie and 24 for anything else.
//
//   Express  4 stops  25 eps  676 min = 11h 16m   ridden 408 = 6h 48m, 60%   8 eps left
//   Rapid    7 stops  28 eps  806 min = 13h 26m   ridden 408,          51%   11 eps left
//   Local   12 stops  37 eps  997 min = 16h 37m   ridden 432 = 7h 12m, 43%   19 eps left (Tower Recap is a stop, not counted)
import { test, expect, settled } from './fixtures.mjs';
import { addSignalTower, addHugeFranchise, riderHistory, TOWER, HUB, HUB_SIDE } from '../support/watch-order.mjs';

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
  [T.digest]: 'skip: Inferred compilation; lists vs main show: 4%',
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
const SUMMARY = { express: ['4 stops', '25 episodes', '11h 16m ride time'], rapid: ['7 stops', '28 episodes', '13h 26m ride time'], local: ['12 stops', '37 episodes', '16h 37m ride time'] };
const SKIPPED = { express: ' 8 stops skipped.', rapid: ' 5 stops skipped.', local: '' };
const RIDDEN = {
  express: { progress: 'test_rider: 60% of the line ridden (6h 48m).', card: 'test_rider has ridden 60% of the line', arrive: '8 episodes left. At 3 a day you arrive on May 15, 2026, 3 days from now.' },
  rapid: { progress: 'test_rider: 51% of the line ridden (6h 48m).', card: 'test_rider has ridden 51% of the line', arrive: '11 episodes left. At 3 a day you arrive on May 16, 2026, 4 days from now.' },
  local: { progress: 'test_rider: 43% of the line ridden (7h 12m).', card: 'test_rider has ridden 43% of the line', arrive: '19 episodes left. At 3 a day you arrive on May 19, 2026, 7 days from now.' },
};

// Each order and service, for the rider with riderHistory(): the rows of the line (stops and junctions, top to bottom),
// "You are here", what the share card shows for each stop (here, done = ridden, dashed = not out yet or a recap not
// ridden, todo), and what + Planning is offered on (every unlisted stop here; Add all leaves out recaps).
const LINES = {
  'release express': {
    rows: [T.tower, ALT_LISTED, T.tower2, SPIN, T.zero, T.tower3],
    here: T.tower2, card: 'done here todo dashed', plan: [T.zero, T.tower3],
  },
  'release rapid': {
    rows: [T.tower, ALT_LISTED, T.nightShift, T.tower2, SPIN, T.zero, T.fresh, T.upcoming, T.tower3],
    here: T.nightShift, card: 'done here todo todo todo dashed dashed', plan: [T.zero, T.fresh, T.upcoming, T.tower3],
  },
  'release local': {
    rows: [T.tower, ALT_LISTED, T.staticSpecial, T.nightShift, T.recap, T.tower2, T.digest, T.shorts, SPIN, T.zero, T.archive, T.fresh, T.upcoming, T.tower3],
    here: T.nightShift, card: 'done done here done todo todo todo todo todo todo dashed dashed', plan: [T.digest, T.shorts, T.zero, T.archive, T.fresh, T.upcoming, T.tower3],
  },
  // story order: the prequel film first, so it is where the rider is; extras follow the season they belong to
  'story express': {
    rows: [T.zero, T.tower, ALT_LISTED, T.tower2, SPIN, T.tower3],
    here: T.zero, card: 'here done todo dashed', plan: [T.zero, T.tower3],
  },
  'story rapid': {
    rows: [T.zero, T.tower, ALT_LISTED, T.tower2, T.nightShift, SPIN, T.fresh, T.upcoming, T.tower3],
    here: T.zero, card: 'here done todo todo todo dashed dashed', plan: [T.zero, T.fresh, T.upcoming, T.tower3],
  },
  'story local': {
    rows: [T.zero, T.tower, ALT_LISTED, T.staticSpecial, T.recap, T.tower2, T.nightShift, T.digest, T.shorts, SPIN, T.archive, T.fresh, T.upcoming, T.tower3],
    here: T.zero, card: 'here done done done todo todo todo todo todo todo dashed dashed', plan: [T.zero, T.digest, T.shorts, T.archive, T.fresh, T.upcoming, T.tower3],
  },
};
const DONE = [T.tower, T.staticSpecial, T.recap]; // ridden in full, where shown (Rewatching counts in full)
const TRANSFERS = '1 other version and 1 spin-off branch off this line. Look for the junctions along the track; each branch is its own line.';

// Records what a canvas is asked to draw, so the share card can be read without reading its pixels: its text (with the
// color it's drawn in), its circles (each stop is one, "You are here" adds a small one inside) and its dashed outlines.
function spyOnCanvas() {
  const P = CanvasRenderingContext2D.prototype, log = [];
  Object.defineProperty(window, '__canvas', { value: log });
  const spy = (name, read) => { const real = P[name]; P[name] = function (...a) { log.push({ call: name, ...read(this, a) }); return real.apply(this, a); }; };
  spy('fillText', (g, a) => ({ text: String(a[0]), style: String(g.fillStyle) }));
  spy('arc', (g, a) => ({ r: a[2] }));
  spy('setLineDash', (g, a) => ({ on: a[0].length > 0 }));
}
const FOOTER = ['A', 'Animetro', 'anime watch orders as train lines'];
const INK = '#eef1fa'; // a ridden stop's name; the others are dimmed
// Opens the share card, reads what it drew, and closes its preview again.
async function shareCard(page) {
  await page.evaluate(() => { window.__canvas.length = 0; });
  await page.locator('#card').click();
  await expect(page.locator('.share-dialog img[alt="Share card preview"]')).toBeVisible();
  const log = await page.evaluate(() => window.__canvas);
  await page.locator('.share-dialog button[value="close"]').click();
  await expect(page.locator('.share-dialog')).toHaveCount(0);
  const texts = log.filter(e => e.call === 'fillText'), at = texts.findIndex(e => e.text.includes(' ride time'));
  const after = texts.slice(at + 1).filter(e => !FOOTER.includes(e.text));
  const names = after.filter(e => !e.text.includes(' has ridden '));
  const arcs = log.filter(e => e.call === 'arc').slice(0, -1).map(e => e.r); // the last circle is the footer's logo
  const here = new Set();
  arcs.forEach((r, i) => { if (r < arcs[0]) here.add(arcs.slice(0, i).filter(x => x === arcs[0]).length - 1); });
  const dashed = log.filter(e => e.call === 'setLineDash').filter((_, i) => i % 2 === 0).map(e => e.on); // each stop sets, then clears
  return {
    facts: texts[at]?.text, progress: after.find(e => e.text.includes(' has ridden '))?.text ?? null, names: names.map(e => e.text),
    states: names.map((e, i) => (here.has(i) ? 'here' : e.style === INK ? 'done' : dashed[i] ? 'dashed' : 'todo')).join(' '),
    stations: arcs.filter(r => r === arcs[0]).length,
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
    years: text(document.querySelector('#years')),
    note: text(document.querySelector('#svc-note')),
    progress: text(shown('#progress')?.querySelector('p')),
    arrive: text(document.querySelector('#arrive')),
    planAll: text(shown('#plan-all')),
    transfers: shown('#transfers') ? text(document.querySelector('#transfer-list')) : null,
    capped: text(shown('#capped')),
    pressed: [...document.querySelectorAll('[data-view][aria-pressed="true"]')].map(b => b.dataset.value),
  };
});
const only = (map, names) => Object.fromEntries(Object.entries(map).filter(([k]) => names.includes(k)));
const titles = rows => rows.filter(r => !r.startsWith('↳'));

const saves = r => r.mutation;
async function open(signIn, world, account, query, { history = false } = {}) {
  const shows = addSignalTower(world.shows);
  if (history) riderHistory(world.accounts.rider, shows);
  const page = await signIn(account);
  await page.addInitScript(spyOnCanvas);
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
    expect(got.years).toBe('Watch order, 2018 to 2027');
    expect(got.note).toBe(NOTE[service] + SKIPPED[service]);
    expect(got.progress).toBe(RIDDEN[service].progress);
    expect(got.arrive).toBe(RIDDEN[service].arrive);
    expect(got.plan).toEqual(line.plan);
    expect(got.planAll).toBe(`Add ${line.plan.length} unwatched to Planning`);
    expect(got.transfers).toBe(TRANSFERS);
    expect(got.capped).toBeNull();

    const card = await shareCard(page);
    expect(card.facts).toBe([...SUMMARY[service], `${order} order`].join('  ·  '));
    expect(card.names).toEqual(stops);
    expect(card.stations).toBe(stops.length);
    expect(card.states).toBe(line.card);
    expect(card.progress).toBe(RIDDEN[service].card);
    nothingWritten(world, guard);
  });
}

test('an empty history: no progress or "You are here", every stop offered, recaps left out of Add all', async ({ signIn, world, guard }) => {
  const page = await open(signIn, world, 'empty', `id=${TOWER.tower}&order=release&stops=local`);
  const rows = [T.tower, ALT, T.staticSpecial, T.nightShift, T.recap, T.tower2, T.digest, T.shorts, SPIN, T.zero, T.archive, T.fresh, T.upcoming, T.tower3];
  const got = await read(page);
  expect(got.rows).toEqual(rows);
  expect(got.listed).toEqual({});
  expect(got.here).toEqual([]);
  expect(got.you).toBe(0);
  expect(got.done).toEqual([]);
  expect(got.summary).toEqual(SUMMARY.local);
  expect(got.progress).toBeNull();
  expect(got.arrive).toBe('At 3 a day you arrive on May 25, 2026, 13 days from now.'); // 37 episodes
  expect(got.plan).toEqual(titles(rows)); // Tower Recap too
  expect(got.planAll).toBe('Add 11 unwatched to Planning'); // not Tower Recap
  const card = await shareCard(page);
  expect(card.facts).toBe([...SUMMARY.local, 'release order'].join('  ·  '));
  expect(card.states).toBe('todo todo todo dashed todo todo todo todo todo todo dashed dashed');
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
  expect(card.states).toBe('todo todo todo dashed');
  expect(card.progress).toBeNull();
  nothingWritten(world, guard);
});

test('missing runtimes: assumed lengths are counted (see the totals) and shown as if AniList had said so', async ({ signIn, world }) => {
  const page = await open(signIn, world, 'guest', `id=${TOWER.tower}&order=release&stops=local`);
  const meta = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#stops > li.stop')].map(li =>
    [li.querySelector('.stop-link b').textContent, li.querySelector('.meta').innerHTML.split('<i></i>')])));
  expect(meta[T.tower2]).toEqual(['TV', 'Winter 2020', '12 × 24m']); // no duration: 24 minutes assumed
  expect(meta[T.archive]).toEqual(['OVA', 'Winter 2023', '1 × 24m']); // the same for an OVA
  expect(meta[T.zero]).toEqual(['Movie', 'Summer 2022']); // no episodes or duration: counted as 1 x 100 minutes, shown without a length
  expect(meta[T.digest]).toEqual(['Movie', 'Spring 2021', '95 min']);
  expect(meta[T.tower3]).toEqual(['TV', 'Winter 2027']); // not out yet: no episodes counted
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
  await page.getByRole('button', { name: 'Local' }).click();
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

test('Add all to Planning saves exactly the unlisted stops it counted', async ({ signIn, world }) => {
  const page = await open(signIn, world, 'rider', `id=${TOWER.tower}&order=story&stops=rapid`, { history: true });
  await page.locator('#plan-all').click();
  await expect(page.locator('#plan-all')).toBeHidden();
  const added = [TOWER.zero, TOWER.tower3, TOWER.upcoming, TOWER.fresh];
  expect([...world.writes].sort((a, b) => a.mediaId - b.mediaId)).toEqual(added.sort((a, b) => a - b).map(mediaId => ({ account: 'test_rider', mediaId, status: 'PLANNING' })));
  expect((await read(page)).listed).toEqual({ ...only(LISTED, titles(LINES['story rapid'].rows)), [T.zero]: 'Planning', [T.tower3]: 'Planning', [T.upcoming]: 'Planning', [T.fresh]: 'Planning' });
});

test('a franchise too big to map stops at 120 stops, says so, and never asks for the rest', async ({ signIn, world, guard }) => {
  addHugeFranchise(world.shows, 130);
  const page = await signIn('guest');
  await page.goto(`/line.html?id=${HUB}&stops=local`);
  await settled(page);
  const got = await read(page);
  expect(got.capped).toBe('This franchise is huge. Showing the first 120 stops.');
  expect(got.summary).toEqual(['120 stops', '131 episodes', '2d 4h ride time']); // 12 + 119 episodes, 3144 minutes
  expect(got.rows[0]).toBe('Grand Junction');
  expect(got.rows.at(-1)).toBe('Grand Junction Platform 119');
  const late = Array.from({ length: 11 }, (_, i) => HUB_SIDE + 119 + i); // platforms 120 to 130
  expect(guard.requests('anilist', r => r.variables?.ids?.some(id => late.includes(id)))).toEqual([]);
  await page.getByRole('button', { name: 'Express' }).click();
  expect((await read(page)).summary).toEqual(['1 stops', '12 episodes', '4h 48m ride time']);
  expect((await read(page)).note).toBe(`${NOTE.express} 119 stops skipped.`);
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
    await page.getByRole('button', { name: 'Express' }).click();
    expect(params(page)).toEqual({ id: String(TOWER.tower), order, stops: 'express' });
    expect((await read(page)).pressed).toEqual([order, 'express']);
    nothingWritten(world, guard);
  });
}
