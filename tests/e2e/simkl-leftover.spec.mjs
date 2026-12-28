// Someone who used backup sync to Simkl before it was removed: any page clears its client ID and login from the browser,
// signed in to AniList or not. (A request to Simkl would fail the test: fixtures.mjs.)
import { test, expect, settled } from './fixtures.mjs';

const LEFT = { 'animetro.sync': '1', 'animetro.simkl.client': 'synthetic-client', 'animetro.simkl.token': '{"access":"synthetic-access","refresh":"synthetic-refresh","expires":0}', 'animetro.simkl.lastWrite': '1' };

for (const [account, path] of [['guest', '/about.html'], ['rider', '/index.html']]) {
  test(`${path} as ${account} forgets Simkl, and nothing else`, async ({ signIn }) => {
    const page = await signIn(account, { ...LEFT, 'animetro.adult': '1' });
    const stored = () => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
    const before = await stored();
    expect(before).toMatchObject(LEFT);
    await page.goto(path);
    await settled(page);
    const after = await stored();
    for (const [k, v] of Object.entries(before)) expect(after[k], k).toBe(k in LEFT ? undefined : v);
  });
}
