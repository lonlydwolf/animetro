// The browser's part of tools/measure.mjs: visits the pages of both builds and writes down what each asked and when it had
// something to show. Every visit's network is a guard of its own, as in the browser tests.
/* global document */
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { startGuard } from '../tests/support/guard.mjs';
import { World } from '../tests/support/world.mjs';
import { pageShims } from '../tests/support/page-shims.mjs';
import { ID, NOW } from '../tests/support/catalog.mjs';
import { addSignalTower, TOWER } from '../tests/support/watch-order.mjs';

const { webs, delay } = JSON.parse(process.env.ANIMETRO_MEASURE);
const CHAIN = 9950, PARTS = 12; // a long series: twelve seasons, each the sequel of the one before
// page: [where, what it says once AniList's answers are on it]
const PAGES = {
  Home: ['index.html', 'ready to watch'], 'My map': ['map.html', 'stations ridden'], Tickets: ['tickets.html', 'stubs collected'], Quiz: ['quiz.html', 'shows on the line'],
  'For you': ['foryou.html', 'your taste line'], History: ['history.html', 'ride calendar'], 'Rapid rating': ['rate.html', '\\d to rate'], Explore: ['explore.html', 'Grand Circle Line'], 'A show': [`anime.html?id=${ID.lantern}`, 'Ep \\d+ / 12'],
  'Line: 8 shows': [`line.html?id=${ID.lantern}`, 'ride time'], 'Line: 15 shows, wide': [`line.html?id=${TOWER.tower}`, 'ride time'], 'Line: 12 seasons in a row': [`line.html?id=${CHAIN}`, 'ride time'],
};

class Slow extends World {
  asked = [];
  waiting = 0; last = 0;
  /** Nothing on its way, and nothing asked for a while after the last answer. */
  async quiet() { while (this.waiting || performance.now() - this.last < 250) await new Promise(r => { setTimeout(r, 25); }); }
  constructor() {
    super();
    addSignalTower(this.shows);
    const seasons = Array.from({ length: PARTS }, (_, i) => ({ ...this.shows.get(ID.lantern), id: CHAIN + i, title: { english: `Long Line ${i + 1}`, romaji: `Long Line ${i + 1}` }, startDate: { year: 2000 + i, month: 1, day: 1 }, relations: [] }));
    seasons.forEach((s, i) => {
      this.shows.set(s.id, s);
      if (i) { s.relations.push({ relationType: 'PREQUEL', node: seasons[i - 1] }); seasons[i - 1].relations.push({ relationType: 'SEQUEL', node: s }); }
    });
  }
  async handle(request) {
    const real = request.service === 'anilist' && request.method === 'POST';
    if (!real) return super.handle(request);
    this.waiting++;
    await new Promise(r => { setTimeout(r, delay); });
    const reply = await super.handle(request).finally(() => { this.waiting--; this.last = performance.now(); });
    this.asked.push({ body: request.body, bytes: Buffer.byteLength(reply.body ?? '') });
    return reply;
  }
}
const shown = text => {
  const visible = e => e.getClientRects().length > 0, main = document.querySelector('main');
  return document.readyState === 'complete' && new RegExp(text, 'i').test(main?.innerText) && ![...document.querySelectorAll('.loading, main .empty')].some(visible);
};

const browser = await chromium.launch({ args: ['--disable-quic', '--force-webrtc-ip-handling-policy', '--webrtc-ip-handling-policy=disable_non_proxied_udp', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', '--ignore-certificate-errors'] });
const seen = new Map();
async function visit(half, account) {
  const world = new Slow(), guard = await startGuard({ web: webs[half], world: () => world }), user = world.accounts[account];
  let kept = { cookies: [], origins: [{ origin: guard.origin, localStorage: [['animetro.sound', '0'], ['animetro.jingles', '1'], ['animetro.token', user.token]].map(([name, value]) => ({ name, value })) }] };
  const open = async at => {
    const context = await browser.newContext({ proxy: { server: guard.origin, bypass: '<-loopback>' }, storageState: kept, ignoreHTTPSErrors: true, serviceWorkers: 'block', locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
    await context.addInitScript(pageShims({ now: at }));
    return context;
  };
  const round = async (page, title) => {
    for (const [name, [path, text]] of Object.entries(PAGES)) {
      world.asked = [];
      const start = performance.now();
      await page.goto(`${guard.origin}/${path}`, { waitUntil: 'commit' });
      await page.waitForFunction(shown, text, { polling: 20 }).catch(() => { throw new Error(`${half}, ${title}: ${name} never said "${text}"`); });
      const ms = Math.round(performance.now() - start);
      world.last = Math.max(world.last, performance.now() - 100);
      await world.quiet(); // what it still asks once something is there
      const { asked } = world, bodies = asked.map(a => a.body);
      seen.set(`${title}\n${name}\n${half}`, { requests: asked.length, kB: Math.round(asked.reduce((n, a) => n + a.bytes, 0) / 1024), ms, twice: [...new Set(bodies.filter((b, i) => bodies.indexOf(b) < i))].map(b => JSON.parse(b).query.replace(/\s+/g, ' ').slice(0, 90)) });
    }
  };
  const who = `${account}, ${user.entries.size} shows`;
  const first = await open(NOW), tab = await first.newPage(); // one tab, as what is kept today is kept for the tab
  await round(tab, `${who}: nothing kept`);
  await round(tab, `${who}: again, within 5 minutes`);
  kept = await first.storageState({ indexedDB: true });
  await first.close();
  const later = await open(NOW + 3600_000);
  await round(await later.newPage(), `${who}: an hour after, the browser started again`);
  await later.close();
  await guard.idle();
  const blocked = guard.blocked.map(e => `${e.url}: ${e.reason}`);
  await guard.close();
  if (blocked.length) throw new Error(`Refused, so the numbers would be wrong: ${[...new Set(blocked)].join('\n')}`);
}
try {
  await Promise.all(Object.keys(webs).flatMap(half => ['rider', 'large'].map(account => visit(half, account))));
} finally { await browser.close(); }
const rows = [...seen.keys()].filter(k => k.endsWith('\nbefore')).map(k => { const [title, page] = k.split('\n'); return { title, page, before: seen.get(k), after: seen.get(`${title}\n${page}\nafter`) }; });
writeFileSync(`${process.env.ANIMETRO_TEST_RESULTS}/visits.json`, JSON.stringify({ rows: rows.sort((a, b) => a.title.localeCompare(b.title)) }));
