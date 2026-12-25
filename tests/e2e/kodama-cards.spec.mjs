// The share cards of the packs beside Shadow Play (whose own are in share.spec.mjs): drawn from a pack's drawing code
// directly, with shows that don't exist.
import { test, expect, settled } from './fixtures.mjs';

const PACKS = ['signal', 'night-network', 'paper-lantern'];
const wear = async (page, id) => {
  await page.goto('/index.html');
  await settled(page);
  expect(await page.evaluate(async id => (await import('./js/frontend/brand/kodama.js')).setPack(id), id)).toBe(true);
};
/** Draws a card: every text on it with where it starts, ends and stands on the card, and how many colors the card has. */
const draw = (page, id, card, data) => page.evaluate(async ([id, card, data]) => {
  const pack = await import(`./js/frontend/brand/cards/${id}.js`), P = CanvasRenderingContext2D.prototype, { fillText } = P, texts = [];
  P.fillText = function (t, x, y, ...rest) {
    const m = this.getTransform(), w = this.measureText(t).width, at = this.textAlign, left = at === 'right' ? x - w : at === 'center' ? x - w / 2 : x, a = m.transformPoint({ x: left, y }), b = m.transformPoint({ x: left + w, y });
    texts.push({ t: String(t), left: a.x / 2, right: b.x / 2, y: a.y / 2 });
    return fillText.call(this, t, x, y, ...rest);
  };
  try {
    const c = await pack[card](data), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = new Set();
    for (let i = 0; i < d.length; i += 4004) seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
    return { size: [c.width, c.height], colors: seen.size, texts };
  } finally { P.fillText = fillText; }
}, [id, card, data]);

const TICKET = {
  no: '0214', name: 'Signal of the Snow Garden', color: '#3f6fc4', cover: null, kind: 'TV · 24 stops', origin: 'Ep 1', terminus: 'Ep 24', single: false, stops: 24,
  boarded: '3 Feb 2026', arrived: '12 Mar 2026', ride: '9h 36m', days: 38, score: { text: '8.5', out: '/10' }, rewatch: null, rider: 'test_rider', nth: '214th',
};
const line = (stops, here, name) => ({
  name: 'Lighthouse', color: '#4db6ac', banner: null, facts: [], progress: 40, rider: 'test_rider',
  stops: Array.from({ length: stops }, (_, i) => ({ name: name(i), state: i < here ? 'done' : i === here ? 'here' : 'todo' })),
});
const PASS = {
  name: 'test_rider', avatar: null, banner: null, color: '#3db4f2', since: 2019, tier: { name: 'Express', jp: '急行', c: '#9b7cb6' }, points: 5240, next: { at: 8000, name: 'Limited Express' }, pct: .31,
  persona: 'The Midnight Line Survivor', stats: [['214', 'titles'], ['3,482', 'episodes'], ['58.2', 'days riding'], ['78', 'mean score']], stamps: [1, 2], stampList: [{ k: '初', got: true, c: '#f39700' }, { k: '百', got: false, c: '#e60012' }],
};
const YEAR = {
  year: 2026, rider: 'test_rider', span: 'January to December', eps: 412, time: '6d 21h', days: 180, streak: { days: 12, text: '3 to 14 May' }, busiest: { name: 'Kumo', color: '#1d2536', eps: 24, time: '9h 36m' },
  months: [10, 20, 30, 40, 90, 60, 50, 40, 30, 20, 12, 10], busiestMonth: 4, monthNames: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], completed: 31, covers: [], districts: ['Drama', 'Mystery'],
};

for (const id of PACKS) {
  test(`${id}: every card is drawn, also without the pack's pictures`, async ({ signIn, context, expected }) => {
    const page = await signIn('guest');
    await wear(page, id);
    const all = async () => {
      for (const [card, data, says] of [['ticket', TICKET, '12 Mar 2026'], ['line', line(6, 3, i => `Season ${i + 1}`), 'Season 4'], ['pass', PASS, '5,240'], ['year', YEAR, '412']]) {
        const { size, colors, texts } = await draw(page, id, card, data);
        expect(size, card).toEqual([2400, 1350]);
        expect(colors, card).toBeGreaterThan(20);
        expect(texts.map(t => t.t).join(' '), card).toContain(says);
        for (const t of texts.filter(t => t.t.length > 2)) { expect(t.left, `${card}: "${t.t}"`).toBeGreaterThanOrEqual(0); expect(t.right, `${card}: "${t.t}"`).toBeLessThanOrEqual(1200); }
      }
    };
    await all();
    expected.errors.push(/Failed to load resource/);
    await context.route(new RegExp(`/packs/${id}/(mark\\.svg|cat-.*|pose-.*)$`), route => route.fulfill({ status: 404, body: '' }));
    await page.reload();
    await settled(page);
    await all();
  });

  test(`${id}: a stop that isn't out says so on a short line and a long one`, async ({ signIn }) => {
    const page = await signIn('guest');
    await wear(page, id);
    for (const [stops, name] of [[6, 'Season'], [12, 'Season'], [12, 'The Apprentice Lighthouse Keeper Who Was Reborn as the Last Tram Driver, Part']]) {
      const l = line(stops, 2, i => `${name} ${i + 1}`);
      l.stops[stops - 1].state = 'soon';
      const said = (await draw(page, id, 'line', l)).texts.map(t => t.t);
      expect(said, `${stops} stops, ${name}`).toContain(stops <= 8 ? 'Coming soon' : `Stop ${stops}${id === 'signal' ? '  C' : ', c'}oming soon`);
      expect(said, `${stops} stops, ${name}`).not.toContain(`Stop ${stops}`);
    }
    // between the names of a long line only the mark can say it
    const [todo, soon] = await page.evaluate(async ([id, l]) => {
      const { line } = await import(`./js/frontend/brand/cards/${id}.js`), url = async state => (await line({ ...l, stops: l.stops.map((p, i) => (i === 6 ? { ...p, state } : p)) })).toDataURL();
      return [await url('todo'), await url('soon')];
    }, [id, line(12, 2, i => `Season ${i + 1}`)]);
    expect(soon === todo).toBe(false);
  });

  test(`${id}: a line with no stop on this service still has a card`, async ({ signIn }) => {
    const page = await signIn('guest');
    await wear(page, id);
    expect((await draw(page, id, 'line', line(0, 0, () => ''))).texts.map(t => t.t).join(' ')).toContain('Lighthouse');
  });

  // docs/brand.md, "Three long names"
  test(`${id}: the three names of a long line never touch, wherever you are on it`, async ({ signIn }) => {
    const page = await signIn('guest');
    await wear(page, id);
    const LONG = i => `The Apprentice Lighthouse Keeper Who Was Reborn as the Last Tram Driver, Part ${i + 1}`, SHORT = i => `Season ${i + 1}`;
    const JP = i => `第${i + 1}期 木曜の雨の日にだけ現れる町で、灯台守の見習いだった私が最後の運転士になるまで`;
    for (const [stops, here, name] of [[20, 0, LONG], [20, 1, LONG], [12, 6, LONG], [20, 18, LONG], [20, 19, LONG], [20, 1, JP], [9, 1, SHORT], [20, 18, SHORT]]) {
      const { texts } = await draw(page, id, 'line', line(stops, here, name)), row = texts.filter(t => t.y > 230 && t.y < 600), at = `${stops} stops, at ${here + 1}, "${name(0).slice(0, 10)}"`;
      const said = row.map(t => t.t).join(' ');
      for (const n of new Set([1, here + 1, stops])) expect(said, at).toContain(name === LONG ? `Part ${n}` : name === JP ? `第${n}期` : `Season ${n}`);
      for (const t of row) {
        expect(t.left, `${at}: "${t.t}"`).toBeGreaterThanOrEqual(60);
        expect(t.right, `${at}: "${t.t}"`).toBeLessThanOrEqual(1160);
        for (const u of row) if (u !== t && Math.abs(u.y - t.y) < 12) expect(t.right + 15 < u.left || u.right + 15 < t.left, `${at}: "${t.t}" and "${u.t}"`).toBe(true);
      }
    }
  });
}
