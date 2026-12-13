// When the driver takes a page for ready: not before it is, and not held up by a question WebKit never answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { session } from './session.mjs';

// Loses the next `n` questions to the page after each load, as WebKit now and then does with one that it is just
// replacing: they never arrive, so nothing ever answers them.
function lose(d, n) {
  const write = d.child.stdin.write.bind(d.child.stdin), seen = { lost: 0 };
  let left = 0;
  d.child.stdin.write = line => {
    const { do: what } = JSON.parse(line);
    if (what === 'load') left = n;
    if (what === 'js' && left > 0) { left--; seen.lost++; return true; }
    return write(line);
  };
  return Object.assign(seen, { stop() { d.child.stdin.write = write; } });
}

test('a page that answers the next question is ready, however the first ones were lost', async t => {
  const d = await session(t);
  const at = Date.now(), lost = lose(d, 2);
  assert.match((await d.open('index.html', { as: 'guest' })).text, /^All aboard/);
  assert.equal(lost.lost, 4, 'two on the way to each of the two pages');
  assert.ok(Date.now() - at < 15_000, 'not the 20 s one lost question used to take');
});

test('a page that never answers is not ready, and the wait ends on time', async t => {
  const d = await session(t);
  await d.open('index.html', { as: 'guest' });
  const at = Date.now(), lost = lose(d, Infinity);
  await assert.rejects(d.open('pass.html', { timeout: 2_500 }), /pass\.html was ready not within 2500 ms: [2-9] question\(s\) to the page went unanswered$/);
  assert.ok(Date.now() - at < 5_000, `${Date.now() - at} ms`);
  lost.stop();
  await d.open('pass.html');
  await d.wait({ text: 'Log in with AniList' });
});

test('a page that lacks its data or its fonts, or is still the one before, is not ready', async t => {
  const d = await session(t);
  const data = d.world.hold('anilist');
  await assert.rejects(d.open('index.html', { as: 'rider', timeout: 2_000 }), /not within 2000 ms: it says it is loading, nothing matches html\[data-ready\]/);
  data.release();
  await d.open('index.html');

  const fonts = d.world.hold('fonts', { match: r => r.url.hostname === 'fonts.gstatic.com' });
  await assert.rejects(d.open('pass.html', { as: 'guest', timeout: 2_000 }), /not within 2000 ms: .*fonts are loading$/);
  fonts.release();
  await d.open('pass.html');

  const send = d.send.bind(d);
  d.send = (what, ...rest) => (what === 'load' ? Promise.resolve() : send(what, ...rest)); // the app never goes there
  await assert.rejects(d.open('pass.html', { timeout: 1_000 }), /not within 1000 ms: still on the page before$/);
  delete d.send;
});
