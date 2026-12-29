// The recap panel never spoils: Kitsu sends more episodes than the panel needs, and only your last two may show what
// happened. Kitsu is a stand-in fetch that answers the page size it's asked for.
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recapPanel } from '../../../web/js/frontend/episodes/recap.js';

globalThis.fetch = async url => {
  const q = new URL(url).searchParams, from = Number(q.get('page[offset]')), n = Number(q.get('page[limit]'));
  const data = Array.from({ length: n }, (_, i) => from + i + 1)
    .map(number => ({ attributes: { number, canonicalTitle: `Title ${number}`, description: `Summary ${number}.`, thumbnail: { original: `https://media.kitsu.app/still-${number}.jpg` } } }));
  return new Response(JSON.stringify({ meta: { count: 26 }, data }));
};

test('summaries and pictures for your last two episodes, only the title of the next, nothing after it', async () => {
  const wait = { outerHTML: '' };
  const el = { hidden: true, innerHTML: '', querySelector: () => wait };
  await recapPanel(el, { id: 1, episodes: 26, status: 'FINISHED' }, { status: 'PAUSED', progress: 7, updatedAt: 1 }, { kitsuId: async () => '42' });
  const shown = re => [...new Set([...wait.outerHTML.matchAll(re)].map(m => +m[1]))];
  assert.deepEqual(shown(/Summary (\d+)\./g), [6, 7]);
  assert.deepEqual(shown(/still-(\d+)\.jpg/g), [6, 7]);
  assert.deepEqual(shown(/Title (\d+)/g), [6, 7, 8]);
});

test('a show on air past its total: the next stop is the episode after yours, which is out', async () => {
  const wait = { outerHTML: '' }, el = { hidden: true, innerHTML: '', querySelector: () => wait };
  const past = { id: 2, episodes: 12, status: 'RELEASING', nextAiringEpisode: { episode: 15 } }; // 13 and 14 are out
  await recapPanel(el, past, { status: 'CURRENT', progress: 12, updatedAt: 1 }, { kitsuId: async () => '43' });
  assert.match(el.innerHTML, /You stopped after episode 12, /, 'not "of 12"');
  assert.match(wait.outerHTML, /Next stop: <b>Episode 13\b/);
  assert.doesNotMatch(wait.outerHTML, /not aired yet/);
});
