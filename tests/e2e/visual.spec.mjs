// How the pages whose layout breaks most easily look, compared with the approved pictures in baselines/<platform>/. Few
// on purpose: each one has to be looked at by a person when it changes. See "Pictures" in AGENTS.md.
import { test, expect, settled } from './fixtures.mjs';
import { ID, NOW } from '../support/catalog.mjs';

const WIDE = { width: 1280, height: 800 }, NARROW = { width: 390, height: 844 };
const SHOTS = [
  ['home', 'index.html', 'rider', WIDE, 'dark'], ['home', 'index.html', 'rider', NARROW, 'light'],
  ['line', `line.html?id=${ID.lantern}`, 'rider', WIDE, 'light'], ['line', `line.html?id=${ID.lantern}`, 'rider', NARROW, 'dark'],
  ['anime', `anime.html?id=${ID.lantern}`, 'rider', WIDE, 'dark'], ['anime', `anime.html?id=${ID.lantern}`, 'guest', NARROW, 'light'],
  ['explore', 'explore.html', 'guest', WIDE, 'light'], ['explore', 'explore.html', 'guest', NARROW, 'dark'],
  ['pass', 'pass.html', 'rider', WIDE, 'dark'], ['pass', 'pass.html', 'rider', NARROW, 'light'],
  ['map', 'map.html', 'rider', WIDE, 'dark'], ['departures', 'departures.html', 'guest', NARROW, 'light'],
];
for (const [name, path, account, size, mode] of SHOTS) {
  const title = `${name}-${size === WIDE ? 'wide' : 'narrow'}-${mode}`;
  test(title, async ({ signIn }) => {
    const page = await signIn(account, { 'animetro.mode': mode });
    await page.setViewportSize(size);
    await page.goto(`/${path}`);
    await settled(page);
    await page.waitForLoadState('networkidle');
    await page.clock.pauseAt(NOW + 60_000); // clocks and countdowns stand still at 10:01:00
    await page.evaluate(() => Promise.all([...document.images].filter(i => i.getBoundingClientRect().top < innerHeight).map(i => i.decode().catch(() => {}))).then(() => null));
    await expect(page).toHaveScreenshot(`${title}.png`);
  });
}
