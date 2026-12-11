import { test } from 'node:test';
import assert from 'node:assert/strict';
import { themeList, episodeRange, pickSource, withoutOgg, unplayable, songLine, isWebKit, lengthTrusted } from '../../../web/js/backend/jingles/themes.js';
import { FRIEREN } from './frieren.mjs';

// Runs in plain Node: no tests/setup.mjs, so no page address, document or window.
test('runs without the browser stand-ins', () => {
  assert.equal(typeof location, 'undefined');
  assert.equal(typeof document, 'undefined');
  assert.equal(typeof window, 'undefined');
});

test('an AnimeThemes answer becomes a theme list: openings first, songs, artists, episodes and files', () => {
  const list = themeList(FRIEREN);
  assert.deepEqual(list.map(t => [t.label, t.group, t.song, t.artists, t.episodes]), [
    ['OP1', '', 'Yuusha', ['YOASOBI'], '1–16'],
    ['OP2', '', 'Haru', ['Yorushika'], '17–28'],
    ['ED1', '', 'Anytime Anywhere', ['milet'], '1–14, 16–28'],
    ['ED1', 'TV Version', 'bliss', [], '1'], // no sequence: numbered from its slug, after the numbered ones
  ]);
  const ed = list[2];
  assert.equal(ed.audio.link, 'https://a.animethemes.moe/Frieren-ED1-NCBD1080-NC.ogg', 'the first version with files plays');
  assert.deepEqual(ed.video, { link: 'https://v.animethemes.moe/Frieren-ED1.webm', resolution: 720, size: 47_000_000 }, 'smallest resolution');
  assert.equal(new Set(list.map(t => t.key)).size, list.length, 'keys are unique');
});

test('missing songs, artists and files leave gaps, not errors', () => {
  const list = themeList({ animethemes: [
    { type: 'OP', sequence: 1, song: null, animethemeentries: [] },
    { type: 'ED', sequence: 1, song: { title: { romaji: null, native: 'ねこ' }, performances: [{ alias: 'Neko Band', as: 'Tama', artist: { name: { main: 'Real Name' } } }, { artist: null }] },
      animethemeentries: [{ episodes: null, videos: { nodes: [{ link: 'https://v.animethemes.moe/x.webm', resolution: null, size: 9, audio: null }] } }] },
    { type: 'IN', sequence: 1, song: { title: {} }, animethemeentries: [{ videos: { nodes: [{ link: 'http://v.animethemes.moe/plain.webm', audio: { link: 'https://evil.example/a.ogg' } }] } }] },
    { type: 'ED', sequence: null, slug: null, song: null, animethemeentries: [] },
    { type: 'XX', sequence: 9 }, null,
  ] });
  assert.deepEqual(list.map(t => [t.label, t.song, t.artists, t.episodes, !!t.audio, !!t.video]), [
    ['OP1', '', [], '', false, false],
    ['ED1', 'ねこ', ['Neko Band (as Tama)'], '', false, true],
    ['ED', '', [], '', false, false], // no number anywhere
    ['IN1', '', [], '', false, false], // only AnimeThemes' own https file servers count
  ]);
  assert.deepEqual(themeList(null), []);
  assert.deepEqual(themeList({}), []);
  assert.equal(songLine(list[0]), 'Untitled');
  assert.equal(songLine(list[1]), '“ねこ” by Neko Band (as Tama)');
});

test('episode lists from every version merge into ranges; anything else is shown as written', () => {
  assert.equal(episodeRange(['1-14, 16', '17-27', '28']), '1–14, 16–28');
  assert.equal(episodeRange(['3']), '3');
  assert.equal(episodeRange(['1-12', 'OVA']), '1-12, OVA');
  assert.equal(episodeRange(['5-2']), '5-2');
  assert.equal(episodeRange([null, '', undefined]), '');
});

test('Ogg plays where the browser can; elsewhere the smallest WebM video is the fallback', () => {
  const [op1] = themeList(FRIEREN);
  const all = () => 'probably';
  const noOgg = t => (t.startsWith('audio/ogg') ? '' : 'maybe');
  assert.deepEqual(pickSource(op1, all), { src: 'https://a.animethemes.moe/Frieren-OP1-NC.ogg', kind: 'ogg', size: 3_700_000 });
  assert.deepEqual(pickSource(op1, noOgg), { src: 'https://v.animethemes.moe/Frieren-OP1.webm', kind: 'webm', size: 41_000_000 });
  assert.equal(pickSource(op1, () => ''), null, 'nothing playable');
  assert.equal(pickSource({ audio: null, video: null }, all), null);
  assert.equal(pickSource({ ...op1, audio: null }, all).kind, 'webm', 'no audio file: the video');
  // an Ogg that fails to play after all: the same question with Ogg ruled out
  assert.equal(pickSource(op1, withoutOgg(all)).kind, 'webm');
  // only an error that says the file can't be played here calls for the fallback; a failed download doesn't
  assert.deepEqual([1, 2, 3, 4].map(code => unplayable({ code })), [false, false, true, true]);
  assert.equal(unplayable(null), false);
  // it asks for Ogg Opus specifically (what AnimeThemes serves), not just any Ogg
  const asked = [];
  pickSource(op1, t => (asked.push(t), ''));
  assert.equal(asked[0], 'audio/ogg; codecs="opus"');
});

// User agents as each engine sends them (the Mac app's is WebKit's own, without a Safari version)
const UA = {
  macApp: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)',
  safari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Safari/605.1.15',
  iosChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/136.0 Mobile/15E148 Safari/604.1',
  chrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36 Edg/157.0.0.0',
  firefox: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15.5; rv:145.0) Gecko/20100101 Firefox/145.0',
};

test('an Ogg length is trusted except in WebKit (the Mac app, Safari, iOS browsers); a WebM length always is', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(UA).map(([k, ua]) => [k, isWebKit(ua)])),
    { macApp: true, safari: true, iosChrome: true, chrome: false, edge: false, firefox: false });
  for (const ua of [UA.macApp, UA.safari, UA.iosChrome]) {
    assert.equal(lengthTrusted('ogg', ua), false);
    assert.equal(lengthTrusted('webm', ua), true, 'the WebM fallback states its length');
  }
  for (const ua of [UA.chrome, UA.edge, UA.firefox]) assert.equal(lengthTrusted('ogg', ua), true);
  assert.equal(lengthTrusted('ogg'), true, 'no user agent: not WebKit');
});
