// The library writes as a screen makes them: a rule from progress.ts builds the change from what the screen shows,
// and saveChecked() decides whether it is written. One test per promise the library makes:
//   a stale screen cannot overwrite newer progress;
//   changing accounts during a save cannot write to the wrong list;
//   catching up on an airing show keeps it Watching.
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveChecked, nextEpisode, watchedUpTo, markCompleted, chooseStatus } from '../../../web/js/backend/library/index.js';

const deferred = () => { let resolve; const promise = new Promise(r => (resolve = r)); return { promise, resolve }; };
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };
// AniList as the library sees it: `list` is each account's list (Map id -> entry); `tok` is who is signed in now
function anilist(list) {
  const state = { tok: 'A', written: [] };
  state.deps = {
    identity: () => ({ riderId: state.tok === 'A' ? 42 : 77, canWrite: true, account: state.tok }),
    lookup: async (user, ids) => new Map(ids.filter(id => list[state.tok].has(id)).map(id => [id, list[state.tok].get(id)])),
    save: async entries => {
      state.written.push({ tok: state.tok, entries });
      for (const e of entries) list[state.tok].set(e.mediaId, { ...list[state.tok].get(e.mediaId), ...e });
      return Object.fromEntries(entries.map((e, i) => [`m${i}`, list[state.tok].get(e.mediaId)]));
    },
    room: async () => {},
  };
  return state;
}
const twelve = { episodes: 12 };

test('a stale screen cannot overwrite newer progress: no rule writes over what AniList has now', async () => {
  // the screen loaded at episode 3; you have since watched to 8 on your phone
  const shown = { status: 'CURRENT', progress: 3 };
  for (const change of [nextEpisode(shown, twelve), watchedUpTo(shown, twelve, 5), markCompleted(shown, twelve), chooseStatus('PAUSED', twelve)]) {
    const list = { A: new Map([[7, { mediaId: 7, status: 'CURRENT', progress: 8 }]]) };
    const s = anilist(list);
    const r = await saveChecked([{ id: 7, seen: shown, change }], s.deps);
    assert.deepEqual(s.written, [], JSON.stringify(change));
    assert.deepEqual(r.changed.get(7), { mediaId: 7, status: 'CURRENT', progress: 8 }, 'the screen is told what AniList has');
    assert.equal(list.A.get(7).progress, 8);
  }
});

test('…and an up-to-date screen saves the change it built', async () => {
  const list = { A: new Map([[7, { mediaId: 7, status: 'CURRENT', progress: 11 }]]) };
  const s = anilist(list);
  const shown = { status: 'CURRENT', progress: 11 };
  const r = await saveChecked([{ id: 7, seen: shown, change: nextEpisode(shown, twelve) }], s.deps);
  assert.deepEqual(s.written, [{ tok: 'A', entries: [{ mediaId: 7, progress: 12, status: 'COMPLETED' }] }]);
  assert.equal(r.saved.get(7).status, 'COMPLETED');
});

test('changing accounts during a save cannot write to the wrong list', async () => {
  // the same show on both lists, at the same episode, so only the account check can stop the write
  const list = { A: new Map([[7, { mediaId: 7, status: 'CURRENT', progress: 3 }]]), B: new Map([[7, { mediaId: 7, status: 'CURRENT', progress: 3 }]]) };
  const s = anilist(list), check = deferred(), lookup = s.deps.lookup;
  const shown = { status: 'CURRENT', progress: 3 };
  const r = saveChecked([{ id: 7, seen: shown, change: nextEpisode(shown, twelve) }], { ...s.deps, lookup: async (...a) => (await check.promise, lookup(...a)) });
  await flush();
  s.tok = 'B'; // signed in as someone else while the check is out
  check.resolve();
  const out = await r;
  assert.equal(out.accountChanged, true);
  assert.deepEqual(s.written, []);
  assert.deepEqual([list.A.get(7).progress, list.B.get(7).progress], [3, 3]);
});

test('catching up on an airing show keeps it Watching', async () => {
  // 6 episodes out, no final count announced: logging the 6th (by +1 or Watched up to here) is not the end
  const airing = { episodes: null, nextAiringEpisode: { episode: 7 } };
  for (const [from, action] of [[5, shown => nextEpisode(shown, airing)], [2, shown => watchedUpTo(shown, airing, 6)]]) {
    const shown = { status: 'CURRENT', progress: from };
    const list = { A: new Map([[7, { mediaId: 7, ...shown }]]) };
    const s = anilist(list);
    const r = await saveChecked([{ id: 7, seen: shown, change: action(shown) }], s.deps);
    assert.ok(r.saved.has(7));
    assert.deepEqual(list.A.get(7), { mediaId: 7, status: 'CURRENT', progress: 6 }, `from episode ${from}`);
  }
  // from Planning it starts the show, still not Completed
  assert.deepEqual(nextEpisode({ status: 'PLANNING', progress: 5 }, airing), { progress: 6, status: 'CURRENT' });
});
