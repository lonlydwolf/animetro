// What each list action writes, in plain Node (no tests/setup.mjs). The actions differ on purpose: +1 and
// "Watched up to here" start a Planning show and complete only at the known final count; Mark completed keeps your
// progress; picking Completed jumps to the final episode; neither takes back one you've logged. The last test holds the
// rules to what each screen built inline before they shared them, that last rule aside.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finishes, logged, watchedUpTo, nextEpisode, markCompleted, chooseStatus } from '../../../web/js/backend/library/progress.js';

const twelve = { episodes: 12 };
const airing = { episodes: null, nextAiringEpisode: { episode: 6 } }; // 5 out, final count unknown
const entry = (status, progress) => ({ status, progress });

test('catching up with an airing show does not complete it; reaching the known final episode does', () => {
  assert.equal(finishes(5, { episodes: null, nextAiringEpisode: { episode: 6 } }), false, 'final count unknown');
  assert.equal(finishes(5, { episodes: 12, nextAiringEpisode: { episode: 6 } }), false);
  assert.equal(finishes(12, { episodes: 12 }), true);
  assert.equal(finishes(1, { episodes: 1, format: 'MOVIE' }), true);
});

test('the episode a +1 logs never passes the final count', () => {
  assert.equal(logged(11, { episodes: 12 }), 12);
  assert.equal(logged(12, { episodes: 12 }), null, 'nothing past the final episode');
  assert.equal(logged(13, { episodes: 12 }), null);
  assert.equal(logged(40, { episodes: null }), 41, 'no known end');
});

test('+1: the next episode, Completed only at the known final count, nothing past it', () => {
  assert.deepEqual(nextEpisode(entry('CURRENT', 3), twelve), { progress: 4 });
  assert.deepEqual(nextEpisode(entry('CURRENT', 11), twelve), { progress: 12, status: 'COMPLETED' });
  assert.equal(nextEpisode(entry('CURRENT', 12), twelve), null, 'nothing to log past the end');
  assert.deepEqual(nextEpisode(entry('CURRENT', 40), { episodes: null }), { progress: 41 }, 'no known end');
});

test('+1 on an airing show you have caught up with stays Watching', () => {
  assert.deepEqual(nextEpisode(entry('CURRENT', 5), airing), { progress: 6 });
  assert.deepEqual(nextEpisode(entry('CURRENT', 5), { episodes: 12, nextAiringEpisode: { episode: 6 } }), { progress: 6 }, 'final count known, not reached');
});

test('+1 keeps the status it finds, except that Planning starts the show', () => {
  assert.deepEqual(nextEpisode(entry('PLANNING', 0), twelve), { progress: 1, status: 'CURRENT' });
  assert.deepEqual(nextEpisode(entry('PAUSED', 4), twelve), { progress: 5 }, 'Paused stays Paused');
  assert.deepEqual(nextEpisode(entry('REPEATING', 3), twelve), { progress: 4 }, 'Rewatching stays Rewatching');
  assert.deepEqual(nextEpisode(entry('REPEATING', 11), twelve), { progress: 12, status: 'COMPLETED' }, '…until its last episode');
});

test('Watched up to here: sets that episode, and adds a show that is not on your list as Watching', () => {
  assert.deepEqual(watchedUpTo(undefined, twelve, 3), { progress: 3, status: 'CURRENT' });
  assert.deepEqual(watchedUpTo(entry('PLANNING', 0), twelve, 12), { progress: 12, status: 'COMPLETED' });
  assert.deepEqual(watchedUpTo(entry('PAUSED', 2), twelve, 7), { progress: 7 });
  assert.deepEqual(watchedUpTo(entry('CURRENT', 2), airing, 5), { progress: 5 }, 'up to the latest aired episode is not the end');
});

test('Mark completed keeps the episodes you logged; picking Completed jumps to the final episode', () => {
  assert.deepEqual(markCompleted(entry('CURRENT', 5)), { progress: 5, status: 'COMPLETED' });
  assert.deepEqual(chooseStatus(entry('CURRENT', 5), twelve, 'COMPLETED'), { status: 'COMPLETED', progress: 12 });
  assert.deepEqual(markCompleted(entry('CURRENT', 7)), { progress: 7, status: 'COMPLETED' });
  assert.deepEqual(chooseStatus(entry('CURRENT', 5), airing, 'COMPLETED'), { status: 'COMPLETED', progress: 5 }, 'no total: the progress you have');
  assert.deepEqual(chooseStatus(entry('CURRENT', 5), twelve, 'PAUSED'), { status: 'PAUSED' });
});

// #98: AniList says 12 episodes, but 15 is next, so 13 and 14 are out and 12 isn't the end
const past = { status: 'RELEASING', episodes: 12, nextAiringEpisode: { episode: 15 } };
test('a show on air past its total: nothing completes it but you, and no episode is out of reach', () => {
  for (const status of ['CURRENT', 'REPEATING', 'PAUSED']) {
    assert.deepEqual(nextEpisode(entry(status, 11), past), { progress: 12 }, `${status}, +1 to the old total`);
    assert.deepEqual(nextEpisode(entry(status, 12), past), { progress: 13 }, `${status}, +1 past it`);
    assert.deepEqual(watchedUpTo(entry(status, 6), past, 14), { progress: 14 }, `${status}, Watched up to here`);
  }
  assert.deepEqual(nextEpisode(entry('PLANNING', 11), past), { progress: 12, status: 'CURRENT' });
  assert.deepEqual(chooseStatus(entry('CURRENT', 14), past, 'COMPLETED'), { status: 'COMPLETED', progress: 14 });
  assert.deepEqual(chooseStatus(entry('CURRENT', 14), past, 'PAUSED'), { status: 'PAUSED' });
  assert.deepEqual(nextEpisode(entry('CURRENT', 11), { ...past, status: 'HIATUS' }), { progress: 12 }, 'on a break');
});

test('Completed never lowers your progress, also once the schedule that took you past the total is gone', () => {
  for (const status of ['RELEASING', 'HIATUS', 'FINISHED', 'CANCELLED']) for (const nextAiringEpisode of [null, { episode: 15 }]) {
    const m = { ...past, status, nextAiringEpisode }, what = `${status}, ${nextAiringEpisode ? '15 next' : 'no schedule'}`;
    for (const listed of ['CURRENT', 'REPEATING', 'PAUSED', 'DROPPED']) {
      assert.deepEqual(chooseStatus(entry(listed, 14), m, 'COMPLETED'), { status: 'COMPLETED', progress: 14 }, `${listed}, ${what}`);
      assert.deepEqual(markCompleted(entry(listed, 14)), { status: 'COMPLETED', progress: 14 }, `${listed}, ${what}`);
    }
  }
  assert.deepEqual(chooseStatus(entry('CURRENT', 13), twelve, 'COMPLETED'), { status: 'COMPLETED', progress: 13 }, 'nor a progress too high by mistake');
  assert.deepEqual(chooseStatus(undefined, twelve, 'COMPLETED'), { status: 'COMPLETED', progress: 12 }, 'not on the list: the final episode');
});

// AniList may have another total by the time it saves than the page has, and may fill it in if no progress is sent
test('Completed always says which progress it means: the higher of the total and yours, unless there is none', () => {
  const none = { status: 'RELEASING', episodes: null, nextAiringEpisode: null };
  for (const [m, seen, sent] of [[past, 6, 12], [past, 12, 12], [past, 14, 14], [twelve, 0, 12], [twelve, 12, 12], [twelve, 14, 14], [none, 8, 8], [{ ...none, episodes: 0 }, 8, 8], [airing, 5, 5]]) {
    assert.deepEqual(chooseStatus(entry('CURRENT', seen), m, 'COMPLETED'), { status: 'COMPLETED', progress: sent }, `${seen} seen, ${JSON.stringify(m)}`);
    assert.deepEqual(markCompleted(entry('CURRENT', seen)), { status: 'COMPLETED', progress: seen }, `Mark completed, ${seen} seen`);
  }
  assert.deepEqual(chooseStatus(undefined, past, 'COMPLETED'), { status: 'COMPLETED', progress: 12 }, 'not on the list');
  for (const seen of [undefined, entry('PLANNING', 0), entry('CURRENT', null)]) assert.deepEqual(chooseStatus(seen, none, 'COMPLETED'), { status: 'COMPLETED' }, 'nothing logged and no total: left to AniList');
});

test('a total that is right still completes the show: at its last episode, and once it is over whatever schedule it was left with', () => {
  assert.deepEqual(nextEpisode(entry('CURRENT', 11), { ...past, nextAiringEpisode: { episode: 12 } }), { progress: 12, status: 'COMPLETED' });
  for (const status of ['FINISHED', 'CANCELLED']) {
    assert.deepEqual(nextEpisode(entry('CURRENT', 11), { ...past, status }), { progress: 12, status: 'COMPLETED' }, status);
    assert.equal(nextEpisode(entry('CURRENT', 12), { ...past, status }), null, status);
    assert.deepEqual(chooseStatus(entry('CURRENT', 6), { ...past, status }, 'COMPLETED'), { status: 'COMPLETED', progress: 12 }, status);
  }
  assert.equal(nextEpisode(entry('CURRENT', 12), { ...past, status: 'NOT_YET_RELEASED' }), null, 'not out yet: no episode 13, whatever its schedule says');
});

// ---- the same changes each screen built inline before -----------------------------------------------------------
// Copied from Home, My pass and the anime page as they were (3a22385), with the helpers they called from fit.ts
// frozen here too, so a change to today's rules can't change both sides. Each is compared only over what that
// screen can show: Home lists Watching and Rewatching; My pass, Watching; the anime page, any status (or, for
// Watched up to here, no entry).
const wasFinishes = (progress, m) => !!m?.episodes && progress >= m.episodes;
const wasLogged = (progress, m, complete = false) => {
  const total = m?.episodes || Infinity;
  return complete ? Math.min(progress, total) : progress + 1 > total ? null : progress + 1;
};
const before = {
  homePlus: (e, m) => { const progress = wasLogged(e.progress ?? 0, m, false); if (progress == null) return null; const finished = wasFinishes(progress, m); return { progress, ...(finished ? { status: 'COMPLETED' } : {}) }; },
  homeComplete: (e, m) => { const progress = wasLogged(e.progress ?? 0, m, true); return { progress, status: 'COMPLETED' }; },
  passPlus: (seen, m) => { const final = m.episodes || 0; const progress = (seen?.progress ?? 0) + 1, done = final > 0 && progress >= final; return { progress, ...(done ? { status: 'COMPLETED' } : {}) }; },
  animePlus: (entry, m) => { const progress = (entry.progress ?? 0) + 1; return { progress, ...(wasFinishes(progress, m) ? { status: 'COMPLETED' } : entry.status === 'PLANNING' ? { status: 'CURRENT' } : {}) }; },
  animeUpTo: (entry, m, progress) => ({ progress, ...(wasFinishes(progress, m) ? { status: 'COMPLETED' } : !entry || entry.status === 'PLANNING' ? { status: 'CURRENT' } : {}) }),
  animeSelect: (v, m) => { const final = m.episodes || 0; return { status: v, ...(v === 'COMPLETED' && final ? { progress: final } : {}) }; },
};
const STATUSES = ['CURRENT', 'PLANNING', 'COMPLETED', 'DROPPED', 'PAUSED', 'REPEATING'];
const shows = [twelve, { episodes: 1 }, { episodes: null }, { episodes: 0 }, {}, airing, { episodes: 12, nextAiringEpisode: { episode: 6 } }];
const progresses = [undefined, null, 0, 1, 4, 5, 11, 12, 13];

test('every screen gets the change it built before (Home, My pass, the anime page)', () => {
  let compared = 0;
  const same = (got, want, what) => { assert.deepEqual(got, want, what); compared++; };
  for (const m of shows) for (const p of progresses) {
    const at = `${JSON.stringify(m)} at ${p}`;
    for (const s of ['CURRENT', 'REPEATING']) {
      same(nextEpisode(entry(s, p), m), before.homePlus(entry(s, p), m), `Home +1, ${s} ${at}`);
      // Completed used to bring a progress past the final count down to it, and doesn't any more (tested above)
      if (!m.episodes || !(p > m.episodes)) same(markCompleted(entry(s, p)), before.homeComplete(entry(s, p), m), `Home Mark completed, ${s} ${at}`);
    }
    // My pass shows +1 only below the final count (its button is gone at the end), so compare where it is shown
    if (!m.episodes || p < m.episodes) same(nextEpisode(entry('CURRENT', p), m), before.passPlus(entry('CURRENT', p), m), `My pass +1 ${at}`);
    for (const s of STATUSES) {
      // the anime page's +1 is likewise only there below the final count
      if (!m.episodes || p < m.episodes) same(nextEpisode(entry(s, p), m), before.animePlus(entry(s, p), m), `anime +1, ${s} ${at}`);
      for (const n of [1, 5, 12]) same(watchedUpTo(entry(s, p), m, n), before.animeUpTo(entry(s, p), m, n), `anime up to ${n}, ${s} ${at}`);
      // and picking it now always sends the progress you have when that is more than the total, or there is none
      if (s !== 'COMPLETED' || !(p > (m.episodes || 0))) same(chooseStatus(entry(s, p), m, s), before.animeSelect(s, m), `anime picks ${s}, ${s} ${at}`);
    }
    for (const n of [1, 5, 12]) same(watchedUpTo(undefined, m, n), before.animeUpTo(undefined, m, n), `anime up to ${n}, not on the list, ${JSON.stringify(m)}`);
  }
  assert.ok(compared > 1000, `compared ${compared} cases`);
});

test('runs without the browser stand-ins', () => {
  for (const name of ['location', 'document', 'window']) assert.equal(name in globalThis, false, name);
});
