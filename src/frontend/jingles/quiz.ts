// Name that opening: a 15-second clip of an opening from a show on your list (started or finished, not Planning),
// four shows to pick from, then the reveal. Ten stops a round. Openings come from AnimeThemes (backend/jingles), so the
// quiz needs Opening jingles on, and only the shows the round needs are looked up there; decoys never are.
import type { Rider } from '../../backend/integrations/anilist/types.js';
import { me } from '../../backend/account/index.js';
import { prefs } from '../shell/prefs.js';
import { header } from '../shell/header.js';
import { art, textOnly } from '../brand/kodama.js';
import { $, $maybe, closest } from '../shell/dom.js';
import { esc, safeUrl, safeColor } from '../shell/escape.js';
import { nsfw } from '../shell/cards.js';
import { message, toast, fail } from '../shell/messages.js';
import { chime } from '../shell/chime.js';
import {
  jinglesOn, setJingles, onJinglesChange, findThemes, JinglesOff, pickSource, withoutOgg, unplayable, songLine,
  quizShows, quizOrder, quizChoices, pickOpening, clipStart, clipEnd, lengthTrusted, SURE_END, verdict, CLIP,
  type CanPlay, type QuizShow, type Source, type Theme,
} from '../../backend/jingles/index.js';

header();
const box = $('#quiz');
const STOPS = 10; // rounds in a game
const LOOKUPS = 30; // at most this many shows asked of AnimeThemes per game (it allows 90 requests a minute)
const AHEAD = 2; // rounds kept ready while you play
const LINES = ['ginza', 'marunouchi', 'tozai', 'chiyoda']; // a metro line color per answer button
const probe = document.createElement('audio');
const canPlay: CanPlay = t => probe.canPlayType(t);
const CUE_WAIT = 35_000; // a clip that isn't ready to play by then is skipped
// A stop in a game: the show, the opening chosen for it, and its own <audio>, cued to the clip (ready says whether
// the clip loaded in time). choices and pick are filled in when the round is played.
interface Round { show: QuizShow; theme: Theme; audio: HTMLAudioElement; src: Source; start: number; ready: Promise<boolean>; choices: QuizShow[]; pick: number | null }
type Feed = ReturnType<typeof feeder>;
interface Game { feed: Feed; rounds: Round[]; score: number; streak: number; best: number; over?: boolean }
let pool: QuizShow[] = [], user: Rider | null = null, game: Game | null = null;
const played = new Set<number>();

const hero = (body: string, sub = '') => `
  <div class="quiz-hero">
    <span class="quiz-roundel" aria-hidden="true">♪</span>
    <h1 id="quiz-h">Name that opening</h1>
    ${sub ? `<p class="hint quiz-sub">${sub}</p>` : ''}
  </div>${body}`;
const offNote = `Turning it on asks <a href="https://animethemes.moe" target="_blank" rel="noopener">AnimeThemes</a> (free, fan-run) for the openings of shows on your list and plays the music from its servers. While it's off, Animetro sends nothing to AnimeThemes.`;
const foot = () => `<p class="hint quiz-foot">Openings from <a href="https://animethemes.moe" target="_blank" rel="noopener">AnimeThemes</a>. <button class="spoiler-btn" data-quiz="off">Turn off opening jingles</button> · <a href="gacha.html">Gacha</a></p>`;

async function boot(): Promise<void> {
  user = await me();
  if (!user) {
    textOnly();
    box.innerHTML = hero(`<div class="quiz-card quiz-gate"><p>The quiz is built from your own AniList list: everything you've started or finished. Connect AniList on My pass first. A username is enough.</p>
      <p class="quiz-actions"><a class="btn" href="pass.html">Connect AniList</a></p></div>`, 'Ten openings from shows you’ve watched. Can you name them?');
    return;
  }
  if (!jinglesOn()) { gateOff(); return; }
  await loadPool();
  ready();
}

function gateOff(): void {
  stop();
  textOnly(false); // the screen before may have been an error
  box.innerHTML = hero(`<div class="quiz-card quiz-gate"><h2>Opening jingles is off</h2><p class="hint">${offNote}</p>
    <p class="quiz-actions"><button class="btn" data-quiz="on">Turn on opening jingles</button></p></div>`, 'Ten openings from shows you’ve watched. Can you name them?');
}

async function loadPool(): Promise<void> {
  if (pool.length || !user) return; // only asked once a rider is connected
  pool = await quizShows(user.id, { adult: prefs.adult });
}

function ready(): void {
  if (!jinglesOn()) { gateOff(); return; } // switched off in another tab while the list loaded
  const u = user;
  if (!u) return; // only reached once a rider is connected
  textOnly(false);
  if (pool.length < 4) {
    box.innerHTML = hero(`<div class="quiz-card quiz-gate"><p>The quiz needs at least 4 shows you've started or finished on AniList${prefs.adult() ? '' : ' (not counting 18+ titles)'}, and ${esc(u.name)} has ${pool.length}. Ride a few more lines and come back.</p>
      <p class="quiz-actions"><a class="btn" href="gacha.html">Find something on the Gacha</a></p></div>`);
    return;
  }
  box.innerHTML = hero(`<div class="quiz-card quiz-start">
      <ol class="quiz-rules">
        <li><span><b>${STOPS} stops.</b> Each plays ${CLIP} seconds of an opening from a show on ${esc(u.name)}'s list.</span></li>
        <li><span><b>Four shows</b> to pick from. Number keys 1 to 4 work too.</span></li>
        <li><span><b>The reveal</b> shows the show and the song, and the song keeps playing while you look.</span></li>
      </ol>
      <p class="quiz-actions"><button class="btn quiz-go" data-quiz="start">Depart <span aria-hidden="true">→</span></button>
        <span class="hint">${pool.length.toLocaleString()} shows on the line</span></p>
    </div>${foot()}`, `Ten openings from ${esc(u.name)}'s watched list. Can you name them?`);
  $('[data-quiz="start"]').focus();
  newGame();
}

// ---- a game ---------------------------------------------------------------------
// The feed looks shows up a few at a time, in the shuffled order, and keeps AHEAD rounds ready. A show AnimeThemes
// doesn't have (or has no opening this browser can play) is skipped. Network errors skip the show too, but three in a
// row, or AnimeThemes asking for a break, end the game with that message.
function feeder(order: QuizShow[]) {
  let i = 0, inflight = 0, misses = 0, errors = 0, failed: unknown = null;
  const out: Round[] = [], waiting: ((r: Round | null) => void)[] = [], cued: Round[] = []; // cued: every clip this feed started loading
  const done = () => failed || ((i >= order.length || i >= LOOKUPS) && !inflight);
  const flush = () => { while (waiting.length && (out.length || done())) waiting.shift()?.(out.shift() || null); };
  const pump = () => {
    while (!failed && inflight < 3 && out.length + inflight < AHEAD + waiting.length && i < order.length && i < LOOKUPS) {
      const show = order[i++]!; // i < order.length
      inflight++;
      void findThemes(show.id, { type: 'OP' }).then(found => {
        if (failed) return; // stopped meanwhile: don't start loading audio for it
        if (!jinglesOn()) { failed ??= new JinglesOff(); return; } // switched off in another tab: load nothing
        errors = 0;
        const theme = found && pickOpening(found.themes, canPlay);
        const r = theme && cue(show, theme);
        if (r) { cued.push(r); out.push(r); } else misses++;
      }, (e: unknown) => {
        if (e instanceof JinglesOff || (e instanceof Error && /break/.test(e.message)) || ++errors >= 3) failed ??= e;
      }).finally(() => { inflight--; pump(); flush(); });
    }
    flush();
  };
  return {
    next: () => new Promise<Round | null>(r => { waiting.push(r); pump(); }), error: () => failed, misses: () => misses, prime: pump,
    // stop loading: what's queued, and a clip a round is still waiting on (the one playing is stopped by stop())
    drop: () => { failed ??= new Error('stopped'); out.length = 0; cued.splice(0).forEach(silence); },
  };
}

function newGame(): void {
  stop();
  // shows from the last games go to the back of the line
  const order = quizOrder(pool).sort((a, b) => Number(played.has(a.id)) - Number(played.has(b.id)));
  game = { feed: feeder(order), rounds: [], score: 0, streak: 0, best: 0 };
  game.feed.prime(); // the first clips load while you read the rules, so Depart starts straight away
}
function start(): void {
  textOnly(false); // the last try may have ended in an error
  if (!game || game.over || game.rounds.length) newGame(); // a finished game's feed is spent, even with no rounds
  void next();
}

async function next(): Promise<void> {
  const g = game;
  if (!g) return; // start() makes one first
  const n = g.rounds.length;
  if (n >= STOPS) { finish(); return; }
  box.innerHTML = `${track()}<div class="quiz-card quiz-wait"><div class="train" aria-hidden="true"><i></i><i></i><i></i></div><p aria-live="polite">Next train arriving…</p></div>`;
  const slow = setTimeout(() => { const p = $maybe('.quiz-wait p'); if (p) p.textContent = 'Still loading… AnimeThemes is slow right now.'; }, 8_000);
  let r: Round | null, missed = 0;
  // a clip that won't load or play is dropped and the next show takes its place; three in a row and the server is
  // too slow (or down) to keep a game going, so it ends with that rather than waiting on and on
  while ((r = await g.feed.next()) && !(await r.ready)) {
    silence(r);
    if (++missed >= 3) { g.feed.drop(); r = null; break; }
    g.feed.prime();
  }
  clearTimeout(slow);
  if (g !== game) { silence(r); return; } // a new game started (or the quiz was switched off) meanwhile
  if (!r) { finish(missed >= 3 ? new Error("AnimeThemes' music server isn't sending clips fast enough right now. Try again in a while.") : g.feed.error()); return; }
  played.add(r.show.id);
  r.choices = quizChoices(r.show, pool);
  r.pick = null;
  g.rounds.push(r);
  g.feed.prime(); // look the next ones up while this one plays
  drawRound(r);
  play(r);
}

// the round as a metro line: a station per stop, green or red once you've guessed, the current one blinking
const track = () => stops() + scoreLine();
const stops = () => {
  const rounds = game?.rounds || [];
  return `<ol class="quiz-track" aria-label="Stops">${Array.from({ length: STOPS }, (_, i) => {
    const r = rounds[i], state = !r ? '' : r.pick == null ? 'now' : r.pick === r.show.id ? 'right' : 'wrong';
    return `<li class="${state}"><span class="sr-only">Stop ${i + 1}${state === 'right' ? ': right' : state === 'wrong' ? ': wrong' : state === 'now' ? ': now' : ''}</span></li>`;
  }).join('')}</ol>`;
};
const scoreLine = () => {
  const rounds = game?.rounds || [];
  return `<p class="quiz-score"><span>Stop <b>${Math.min(rounds.length || 1, STOPS)}</b> of ${STOPS}</span><span>Score <b>${game?.score || 0}</b></span>${game && game.streak > 1 ? `<span class="quiz-streak">${game.streak} in a row</span>` : ''}</p>`;
};

function drawRound(round: Round): void {
  const n = game?.rounds.length ?? 0;
  box.innerHTML = `${track()}
    <div class="quiz-card quiz-round">
      <div class="quiz-player">
        <button class="quiz-speaker" data-quiz="replay" style="--p:0" aria-label="Replay the clip">
          <span class="quiz-eq" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
          <span class="quiz-left" aria-hidden="true">${CLIP}</span>
        </button>
        <div class="quiz-q">
          <p class="quiz-kicker">Stop ${n} · ${esc(round.theme.label.replace(/^OP/, 'Opening '))}</p>
          <h2>Which show is this from?</h2>
          <p class="hint" id="quiz-status" aria-live="polite">Listen…</p>
        </div>
      </div>
      <div class="quiz-choices" role="group" aria-label="Your guess">${round.choices.map((m, i) => `
        <button class="quiz-choice" data-pick="${m.id}" style="--c:var(--${LINES[i]})"><kbd>${i + 1}</kbd><span>${esc(m.name)}</span></button>`).join('')}
      </div>
      <div id="quiz-reveal"></div>
    </div>`;
}

// ---- audio ------------------------------------------------------------------------
// Each round has its own <audio>, loaded and cued to its clip while the round before plays: seeking into an Ogg file
// over the network can take seconds, and a round should start the moment you press Next. Only the current one is in
// the page (#quiz-audio).
let clock = 0, round: Round | null = null;
const audio = () => round?.audio;
// null when the opening has no file this browser can play (pickOpening only picks ones that have)
function cue(show: QuizShow, theme: Theme): Round | null {
  const src = pickSource(theme, canPlay);
  if (!src) return null;
  const a = document.createElement('audio');
  a.preload = 'auto';
  const r: Omit<Round, 'ready'> = { show, theme, audio: a, src, start: 0, choices: [], pick: null };
  const ready = new Promise<boolean>(resolve => {
    const timer = setTimeout(() => done(false), CUE_WAIT);
    const done = (ok: boolean) => { clearTimeout(timer); a.onloadedmetadata = a.onprogress = a.onsuspend = a.onseeked = a.oncanplay = null; resolve(ok); };
    // Ogg files have no seek index, so jumping ahead means probing the file over the network, a second or more a probe.
    // Instead the clip downloads from the start and the clip is cued inside what has arrived, which is instant.
    const arrived = () => (a.buffered.length && a.buffered.start(0) < 0.5 ? a.buffered.end(0) : 0);
    let cued = false;
    const cueAt = (end: number) => {
      if (cued) return;
      cued = true;
      r.start = clipStart(clipEnd(end, sure())); // unsure of the length: within the first SURE_END seconds
      if (r.start) a.currentTime = r.start; else if (a.readyState >= 3) done(true); else a.oncanplay = () => done(true);
    };
    // the whole opening (its first 90 seconds) has arrived, or the browser paused the download with more than a clip
    const enough = () => arrived() > CLIP + 1;
    const sure = () => lengthTrusted(r.src.kind, navigator.userAgent); // WebKit only estimates an Ogg file's length
    a.onprogress = () => (sure() ? Number.isFinite(a.duration) && arrived() >= Math.min(a.duration, 90) - 0.5 : arrived() >= SURE_END) && cueAt(arrived());
    a.onsuspend = () => enough() && cueAt(arrived());
    // a slow download: settle for a clip's worth after a few seconds, and for whatever has arrived a little later
    a.onloadedmetadata = () => {
      setTimeout(() => enough() && cueAt(arrived()), 4_000);
      setTimeout(() => cueAt(arrived()), 12_000);
    };
    a.onseeked = () => (a.readyState >= 3 ? done(true) : (a.oncanplay = () => done(true)));
    a.addEventListener('error', () => {
      if (!a.getAttribute('src')) return;
      // the Ogg can't be played here after all: the video's sound. A failed download just skips the show.
      const other = r.src.kind === 'ogg' && unplayable(a.error) && pickSource(r.theme, withoutOgg(canPlay));
      if (other && round !== r && jinglesOn()) { r.src = other; a.dataset['kind'] = other.kind; a.src = other.src; return; }
      if (round === r) toast(r.pick == null ? "The clip stopped loading. Take a guess, or try the next stop." : 'The song stopped playing. AnimeThemes may be busy.');
      done(false);
    });
  });
  a.dataset['kind'] = r.src.kind;
  a.src = r.src.src;
  for (const ev of ['playing', 'pause', 'ended', 'waiting']) a.addEventListener(ev, () => { if (round === r) tick(); });
  a.addEventListener('playing', () => { if (round === r) status(r.pick == null ? 'Listen… which show is it?' : ''); });
  return Object.assign(r, { ready });
}
function silence(r: Pick<Round, 'audio'> | null | undefined): void {
  const a = r?.audio;
  if (!a) return;
  a.pause();
  a.removeAttribute('src');
  a.load(); // stops the download too
  a.remove();
}
function play(r: Round): void {
  if (round && round !== r) silence(round);
  round = r;
  r.audio.id = 'quiz-audio';
  document.body.append(r.audio); // no controls, so it's invisible; the speaker is its control
  go();
}
function go(): void {
  if (!jinglesOn()) { gateOff(); return; } // switched off in another tab: playing on would load more from AnimeThemes
  audio()?.play().catch((e: unknown) => {
    const name = (e as { name?: string } | null)?.name;
    if (name === 'AbortError' || name === 'NotSupportedError') return; // a newer clip, or the error event handles it
    status('Press the speaker to play the clip.');
  });
}
function replay(): void {
  const r = round, a = r?.audio;
  if (!r || !a) return;
  if (r.pick != null) { if (a.paused) go(); else a.pause(); return; }
  if (!a.paused) { a.pause(); return; }
  if (a.ended || a.currentTime - r.start >= CLIP - 0.1) a.currentTime = r.start;
  go();
}
const status = (text: string) => { const el = $maybe('#quiz-status'); if (el) el.textContent = text; };
// the countdown ring and seconds left, smooth while it plays; the clip stops itself after CLIP seconds until you guess
function tick(): void {
  cancelAnimationFrame(clock);
  const r = round, speaker = $maybe('.quiz-speaker'), a = r?.audio;
  if (!r || !a || !speaker) return;
  const heard = Math.max(0, a.currentTime - r.start);
  if (r.pick == null) {
    if (heard >= CLIP || a.ended) { // an opening shorter than its clip ends the clip with it
      a.pause();
      speaker.style.setProperty('--p', '1');
      $('.quiz-left').textContent = '↺';
      status('Clip over. Press the speaker to hear it again, or take a guess.');
      return;
    }
    speaker.style.setProperty('--p', String(Math.min(1, heard / CLIP)));
    $('.quiz-left').textContent = String(Math.ceil(CLIP - heard));
  }
  speaker.classList.toggle('on', !a.paused);
  if (!a.paused) clock = requestAnimationFrame(tick);
}
function stop(): void {
  cancelAnimationFrame(clock);
  silence(round);
  round = null;
  game?.feed.drop();
  game = null;
}

// ---- guessing ------------------------------------------------------------------------
function guess(id: number): void {
  const r = round, g = game;
  if (!r || r.pick != null || !g) return; // a round being played always has its game
  r.pick = id;
  const right = id === r.show.id;
  g.score += Number(right);
  g.streak = right ? g.streak + 1 : 0;
  g.best = Math.max(g.best, g.streak);
  if (right) chime('tick'); // the departure chime, if Chimes are on (home page)
  document.querySelectorAll<HTMLButtonElement>('.quiz-choice').forEach(b => {
    b.disabled = true;
    const it = Number(b.dataset['pick']);
    b.classList.toggle('right', it === r.show.id);
    b.classList.toggle('wrong', it === id && !right);
    b.classList.toggle('dim', it !== r.show.id && it !== id);
  });
  $('.quiz-track').outerHTML = stops();
  $('.quiz-score').outerHTML = scoreLine();
  $('.quiz-round').classList.add(right ? 'got' : 'missed');
  const m = r.show, last = g.rounds.length >= STOPS;
  $('#quiz-reveal').innerHTML = `
    <div class="quiz-reveal" style="--c:${safeColor(m.color, 'var(--platform)')}">
      <a class="quiz-cover${nsfw(m)}" href="anime.html?id=${+m.id}"><img src="${safeUrl(m.cover) || ''}" alt=""></a>
      <div>
        <p class="quiz-verdict">${right ? (g.streak > 2 ? `Right! ${g.streak} in a row.` : 'Right!') : 'Not this time.'}</p>
        <h3><a href="anime.html?id=${+m.id}">${esc(m.name)}</a></h3>
        <p class="quiz-song"><span class="quiz-tag">${esc(r.theme.label)}</span> ${esc(songLine(r.theme))}</p>
        <p class="quiz-actions"><button class="btn" data-quiz="next">${last ? 'See your ticket' : 'Next stop'} <span aria-hidden="true">→</span></button>
          <button class="btn ghost" data-quiz="replay">Pause or play</button></p>
      </div>
    </div>`;
  $('[data-quiz="next"]').focus();
  status('');
  $('.quiz-left').textContent = right ? '✓' : '✗';
  $('.quiz-speaker').style.setProperty('--p', '1');
  $('.quiz-speaker').setAttribute('aria-label', 'Pause or play the song');
  if (audio()?.paused) go(); // the reveal plays the rest of the song
}

function finish(error?: unknown): void {
  const g = game;
  if (!g) return;
  stop();
  game = g; // the ticket is drawn from it
  g.over = true;
  const total = g.rounds.length;
  if (!total) {
    if (error) textOnly();
    box.innerHTML = hero(`<div class="quiz-card quiz-gate"><p>${error ? esc(message(error)) : `AnimeThemes didn't have openings for the shows it was asked about (${g.feed.misses()} tried). Try again for a different set.`}</p>
      <p class="quiz-actions"><button class="btn" data-quiz="start">Try again</button></p></div>${foot()}`);
    return;
  }
  const v = verdict(g.score, total);
  if (g.score / total >= 0.6) chime('done');
  box.innerHTML = `${track()}
    <div class="quiz-card quiz-end">
      <div class="quiz-ticket">
        <small>Name that opening · ${esc(user?.name)}</small>
        <b class="quiz-final">${g.score}<span>/${total}</span></b>
        <span class="quiz-rank">${esc(v.name)}</span>
        <p>${esc(v.line)}${g.best > 2 ? ` Best run: ${g.best} in a row.` : ''}</p>
        ${total < STOPS ? `<p class="hint">${error ? esc(message(error)) : `Only ${total} of the shows AnimeThemes was asked about had openings, so this run was short.`}</p>` : ''}
      </div>
      <ol class="quiz-log">${g.rounds.map(r => `
        <li class="${r.pick === r.show.id ? 'right' : 'wrong'}">
          <a class="${nsfw(r.show).trim()}" href="anime.html?id=${+r.show.id}"><img src="${safeUrl(r.show.cover) || ''}" alt="" loading="lazy"></a>
          <div><b>${esc(r.show.name)}</b><small>${esc(r.theme.label)} · ${esc(songLine(r.theme))}</small></div>
          <span aria-label="${r.pick === r.show.id ? 'Right' : 'Wrong'}">${r.pick === r.show.id ? '✓' : '✗'}</span>
        </li>`).join('')}</ol>
      <p class="quiz-actions"><button class="btn" data-quiz="start">Play again</button><a class="btn ghost" href="gacha.html">Back to the Gacha</a></p>
    </div>${foot()}`;
  $('[data-quiz="start"]').focus();
}

// ---- controls ------------------------------------------------------------------------
document.addEventListener('click', e => {
  const pick = closest(e, '[data-pick]');
  if (pick) { guess(Number(pick.dataset['pick'])); return; }
  const b = closest(e, '[data-quiz]');
  if (!b) return;
  const what = b.dataset['quiz'];
  if (what === 'replay') replay();
  if (what === 'next') void next();
  if (what === 'start') start();
  if (what === 'on') {
    setJingles(true);
    toast('Opening jingles on.');
    switchedOn();
  }
  if (what === 'off') {
    setJingles(false);
    toast('Opening jingles off. Nothing more is asked of AnimeThemes.');
    gateOff();
  }
});
document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || (e.target as Element | null)?.matches?.('input, select, textarea')) return;
  const choice = document.querySelectorAll<HTMLElement>('.quiz-choice:not(:disabled)')[Number(e.key) - 1];
  if (/^[1-4]$/.test(e.key) && choice) { e.preventDefault(); choice.click(); }
});

function switchedOn(): void {
  box.innerHTML = `<div class="loading">${art('loading', 'kodama-loading')}<p>Loading your list…</p></div>`;
  loadPool().then(ready, (err: unknown) => fail(box, err));
}
// Switched in another tab: off stops the clip and drops every queued one; on picks up from the "it's off" screen.
onJinglesChange(on => {
  if (!user) return; // not connected (or still loading): that screen says what's needed either way
  if (!on) gateOff();
  else if ($maybe('[data-quiz="on"]')) switchedOn();
});

boot().catch((e: unknown) => fail(box, e));
