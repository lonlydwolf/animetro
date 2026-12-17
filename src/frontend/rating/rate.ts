// Rapid rating: one finished, unscored show at a time. Press a number and the next one pulls in.
// Scores save in the background, one after another, so fast rating can't trip AniList's rate limit or land
// out of order. A show goes back in line if AniList refused its score. One whose answer never came may be saved, so it
// stays rated, is never sent again by itself, and is kept for checking (backend/library/unconfirmed.ts); undoing it
// asks AniList what it has first. Scores belong to the account the page was built for: if another tab signs in as
// someone else or signs out, the ones not sent yet are dropped, and the page stops and lists them instead of saving
// them anywhere.
import { me, identity, type Identity } from '../../backend/account/index.js';
import { title } from '../../backend/integrations/anilist/media.js';
import { prefs } from '../shell/prefs.js';
import { header } from '../shell/header.js';
import { $, closest } from '../shell/dom.js';
import { esc } from '../shell/escape.js';
import { FORMAT } from '../shell/labels.js';
import { cover, tint, nsfw } from '../shell/cards.js';
import { toast, fail } from '../shell/messages.js';
import { reportSavesInFlight } from '../../platform/window.js';
import { unscored, saveScore, checkList, AccountChanged, NotConfirmed, finishedOn, scale, type ScoreButton, type Unscored } from '../../backend/library/index.js';

// A show waiting for its score. seq numbers its saves; saved is the score AniList last confirmed (none: it had none);
// unsure is the score of its latest save if AniList never confirmed it (0: an undo), until AniList is asked.
type Entry = Unscored & { seq?: number; saved?: number; unsure?: number };
// One score on its way: n is its ticket (the entry's seq when it was given), at says when it was given on this page.
interface Job { e: Entry; v: number; n: number; at: number }

header();
const page = $('#page');
let queue: Entry[] = [], done: { e: Entry; v: number }[] = [], steps: ScoreButton[] = [], saving: Promise<unknown> = Promise.resolve(), pending = 0;
// Who the page was built for, and what it gave up when that stopped being who is signed in: the scores still waiting
// (not sent yet), and for each show its latest score that wasn't saved (0: an undo). maybe: for each show, its latest
// score AniList never confirmed (listed once the page stops, while still unsure).
let owner: Identity | undefined, rider = '', waiting: Job[] = [], stopped = false, given = 0;
const lost = new Map<Entry, Job>(), maybe = new Map<Entry, Job>(), checking = new Set<Entry>();
const changed = (): boolean => { const now = identity(); return !owner || now?.riderId !== owner.riderId || now?.account !== owner.account; };

const label = (v: number): string | number => steps.find(s => s.value === v)?.label ?? v;
// one line instead of a key under every button: the keys are the numbers, except 0 for the tenth
const keysHint = () => (steps.length < 10 ? `Keys 1–${steps.length}`
  : steps[0]?.label === '1' ? 'Keys 1–9, and 0 for 10' : `Keys 1–9 for ${steps[0]?.label}–${steps[8]?.label}, and 0 for ${steps[9]?.label}`);
// screen readers hear what happened and which show is up now (the toast is for errors)
const say = (msg: string): void => { $('#rate-live').textContent = `${msg} ${queue[0] ? `Now: ${title(queue[0].media)}. ${queue.length} to rate.` : 'All rated.'}`; };
// The Mac app can't run beforeunload when its window closes or quits, so it asks before leaving while this is above 0.
const busy = (): void => reportSavesInFlight(pending);

async function boot(): Promise<void> {
  const user = await me();
  if (!user || !user.canWrite) {
    page.innerHTML = `<section class="fy-hero"><h1>Rapid rating</h1>
      <p class="hint" style="font-size:1rem;max-width:56ch">Score every show you've finished but never rated, one keypress each. ${user
        ? 'Saving scores needs you logged in with AniList; a username alone can only read your list.'
        : 'Connect AniList and log in to start.'}</p>
      <a class="btn" href="pass.html">${user ? 'Log in with AniList' : 'Connect AniList'}</a></section>`;
    return;
  }
  owner = identity(); // read now, with me()'s answer: the account everything below is for
  rider = user.name;
  const d = await unscored<Entry>(user.id);
  if (changed()) return stop(); // switched while the list loaded: it's someone else's
  steps = scale(d.scoreFormat);
  queue = d.shows.filter(e => !e.media.isAdult || prefs.adult()); // 18+ titles stay hidden unless 18+ is on
  draw();
}

// Redraw, keeping keyboard focus on the same control (or the first score button) if it was on this page.
function draw(): void {
  const f = page.contains(document.activeElement) ? document.activeElement as HTMLElement : null; // a button, or a link like the poster
  const again = f?.matches('button') && (f.dataset.v ? `[data-v="${f.dataset.v}"]` : 'skip' in f.dataset ? '[data-skip]' : 'undo' in f.dataset ? '[data-undo]' : null);
  paint();
  if (f) ((again && page.querySelector<HTMLElement>(`${again}:not(:disabled)`)) || page.querySelector<HTMLElement>('.rate-scale button, .rate-done .btn'))?.focus({ preventScroll: true });
}

function paint(): void {
  if (stopped) { paintStopped(); return; }
  const e = queue[0], m = e?.media;
  page.innerHTML = `
    <section class="rate-head">
      <div><h1>Rapid rating</h1>
        <p class="hint">Shows you've finished but never scored, most recent first. Rated ones leave the line.</p></div>
      <p class="rate-count"><b>${queue.length}</b> to rate${done.length ? `<span> · ${done.length} rated now</span>` : ''}</p>
    </section>
    ${e && m ? `
    <div class="rate-stage"><article class="rate-card${nsfw(m)}" style="--c:${tint(m, 'var(--platform)')}">
      <a class="rate-poster" href="anime.html?id=${m.id}" title="Details"><img src="${cover(m, 'extraLarge')}" alt=""></a>
      <div class="rate-body">
        <p class="rate-meta">${esc([FORMAT[m.format ?? ''], m.seasonYear, (m.episodes ?? 0) > 1 ? `${m.episodes} episodes` : ''].filter(Boolean).join(' · '))}</p>
        <h2>${esc(title(m))}</h2>
        ${m.title?.romaji && m.title.romaji !== title(m) ? `<p class="rate-alt">${esc(m.title.romaji)}</p>` : ''}
        <p class="hint">Finished ${finishedOn(e).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}${m.averageScore ? ` · AniList average ${m.averageScore}%` : ''}</p>
        ${m.genres?.length ? `<div class="tags">${m.genres.slice(0, 4).map(g => `<span class="tag">${esc(g)}</span>`).join('')}</div>` : ''}
        <div class="rate-scale" role="group" aria-label="Your score" style="--n:${steps.length}">
          ${steps.map(s => `<button type="button" data-v="${s.value}" aria-label="Score ${s.value}" aria-keyshortcuts="${s.key}"><b>${esc(s.label)}</b></button>`).join('')}
        </div>
        <div class="rate-tools">
          <button class="btn ghost" type="button" data-skip${queue.length < 2 ? ' disabled' : ''}>Skip for now <kbd>S</kbd></button>
          <button class="btn ghost" type="button" data-undo${done.length ? '' : ' disabled'}>Undo <kbd>U</kbd></button>
          <small class="rate-keys">${keysHint()}</small>
        </div>
      </div>
    </article></div>
    ${queue.length > 1 ? `<section class="rate-next"><h3>Next stops</h3><div>${queue.slice(1, 11).map((x, i) => `
      <button type="button" class="${nsfw(x.media).trim()}" data-jump="${i + 1}" title="Rate ${esc(title(x.media))} now"><img src="${cover(x.media)}" alt="${esc(title(x.media))}" loading="lazy"></button>`).join('')}
      ${queue.length > 11 ? `<span>+${queue.length - 11}</span>` : ''}</div></section>` : ''}`
    : `<section class="rate-done">
      <span class="roundel" aria-hidden="true">終</span>
      <h2>End of the line</h2>
      <p class="hint">${done.length ? `You rated ${done.length} ${done.length === 1 ? 'show' : 'shows'}. ` : ''}Every show you've finished has a score. Your scores sharpen the picks on For you.</p>
      <p><a class="btn" href="foryou.html">See what fits you</a> ${done.length ? '<button class="btn ghost" type="button" data-undo>Undo last</button>' : ''}</p>
    </section>`}
    ${done.length ? `<section class="rate-log"><h3>Punched just now</h3><div>${done.slice(0, 12).map((x, i) => `
      <a href="anime.html?id=${x.e.media.id}" class="${i === 0 ? 'new' : ''}${nsfw(x.e.media)}" title="${esc(title(x.e.media))}" aria-label="${esc(`${title(x.e.media)}, rated ${label(x.v)}`)}"><img src="${cover(x.e.media)}" alt="" loading="lazy"><b>${esc(label(x.v))}</b></a>`).join('')}</div></section>` : ''}`;
}

// The login changed under the page: what it shows and what it has queued belong to an account that is no longer signed
// in. Nothing more is sent (saveScore() would refuse anyway), and the page says which scores that leaves unsaved. A
// score already on its way went out as the old account and may still land there; the page says so until it's answered.
function paintStopped(): void {
  const unsaved = [...lost.values()].sort((a, b) => a.at - b.at).map(({ e, v }) => `<li><a href="anime.html?id=${e.media.id}">${esc(title(e.media))}</a> · ${v
    ? `your ${esc(label(v))}` : `your undo (AniList ${e.saved ? `keeps ${esc(label(e.saved))}` : 'has no score for it'})`}</li>`).join('');
  const unsure = [...maybe.values()].filter(j => j.e.unsure !== undefined).sort((a, b) => a.at - b.at).map(({ e, v }) => `<li><a href="anime.html?id=${e.media.id}">${esc(title(e.media))}</a> · ${v ? `your ${esc(label(v))}` : 'your undo'}</li>`).join('');
  page.innerHTML = `<section class="rate-done rate-stopped">
      <span class="roundel" aria-hidden="true">止</span>
      <h2>Your AniList login changed</h2>
      <p class="hint">You were signed out, or another account signed in, so Rapid rating stopped here. Scores given as ${esc(rider)} are never saved to another account.</p>
      ${unsaved ? `<p><b>Not saved</b>, so ${esc(rider)}'s list doesn't have them:</p><ul class="rate-unsaved">${unsaved}</ul>` : '<p class="hint">No score was left unsaved.</p>'}
      ${unsure ? `<p><b>Sent, but AniList never confirmed them</b>, so ${esc(rider)}'s list may or may not have them. Nothing is sent again by itself:</p><ul class="rate-maybe">${unsure}</ul>` : ''}
      ${pending ? `<p class="hint rate-sending">${pending === 1 ? 'One score is' : `${pending} scores are`} still on ${pending === 1 ? 'its' : 'their'} way to ${esc(rider)}, sent before the change.</p>` : ''}
      <p><button class="btn" type="button" data-reload>Start over as who's signed in now</button></p>
    </section>`;
}
// `first`: the score that found out (it was refused, so it's lost too).
function stop(first?: Job): void {
  const now = [...(first ? [first] : []), ...waiting].filter(j => j.e.seq === j.n); // each show's latest score
  for (const j of now) lost.set(j.e, j);
  pending -= waiting.length; // dropped before their turn: they never start
  waiting = [];
  busy();
  const news = !stopped || now.length;
  stopped = true;
  draw();
  if (!news) return;
  const n = lost.size, what = n ? `${n} ${n === 1 ? 'score wasn\'t' : 'scores weren\'t'} saved.` : 'No score was left unsaved.';
  toast(`Your AniList login changed. ${what}`);
  $('#rate-live').textContent = `Your AniList login changed. Rating stopped. ${what}`;
}

// Save one score, as the account the page was built for. Each change for a show gets a ticket; only the latest one
// may undo the screen after a failure.
function send(e: Entry, v: number): void {
  const job: Job = { e, v, n: e.seq = (e.seq || 0) + 1, at: given++ };
  waiting.push(job);
  pending++;
  busy();
  saving = saving.then(async () => {
    if (!waiting.includes(job)) return; // dropped by stop() while it waited its turn (and already counted down)
    waiting = waiting.filter(j => j !== job);
    try {
      // an undo given while its score was on its way, whose answer was then lost: find out first (sendUndo())
      if (!v && e.unsure && !await sendUndo(job)) return;
      // what AniList had for it as far as the page knows: nothing, or what it last confirmed (not known after a lost answer)
      const before = e.unsure === undefined ? e.saved ?? 0 : undefined;
      await saveScore(e.media.id, v, owner, before === undefined ? {} : { before })
        // confirmed: what AniList has now, whatever an earlier change left unsure (scores go out one at a time)
        .then(() => { e.saved = v; e.unsure = undefined; }, err => failed(job, err));
    } finally { pending--; busy(); if (stopped) draw(); }
  });
}
// An undo that was given while its score was still on its way, and that score's answer was lost: AniList may have it, or
// whatever it had before, or by now another score given somewhere else. One fresh read decides, as in undoUnsure():
// true to send the undo (AniList has that score); otherwise nothing is sent and the screen shows what AniList has.
async function sendUndo(job: Job): Promise<boolean> {
  const { e } = job, id = e.media.id, sent = e.unsure;
  if (e.seq !== job.n) return false; // a newer change for this show is next, and decides what it ends up as
  const r = await checkList([id]);
  if (r.accountChanged || changed()) { stop(job); return false; }
  if (stopped || e.seq !== job.n) return false;
  const score = r.list?.get(id)?.score;
  if (!r.list || typeof score !== 'number') { // not known: the show stays rated, its score still unsure
    queue = queue.filter(x => x !== e);
    done.unshift({ e, v: sent! });
    draw();
    toast(`Couldn't check ${title(e.media)} with AniList, so the undo wasn't sent. Try again in a moment.`);
    return false;
  }
  e.unsure = undefined;
  e.saved = score;
  if (score === sent) return true;
  if (score) { // another score, given somewhere else: left as it is, and not on the line or undoable here
    queue = queue.filter(x => x !== e);
    draw();
    toast(`AniList has ${label(score)} for ${title(e.media)}, given somewhere else, so it was left as it is.`);
  }
  return false; // none: never saved, and already back on the line
}
function failed(job: Job, err: unknown): void {
  const { e, n } = job;
  // Sent, and AniList never said: it may be saved. Never "not saved", never put back in line as if it weren't, never
  // resent. The rider can go on rating; undoing it asks AniList first (undo()).
  if (err instanceof NotConfirmed) {
    e.unsure = job.v; // a newer change for this show, already on its way, can't take AniList's old score for granted
    maybe.set(e, job);
    if (e.seq !== n) return; // that newer change decides what it ends up as
    if (stopped || changed()) { if (stopped) draw(); else stop(); return; }
    toast(`AniList didn't confirm ${job.v ? `${title(e.media)}'s score` : `the undo for ${title(e.media)}`}, so it may or may not be saved. Nothing is sent again by itself.`);
    say(`${title(e.media)} may not be saved.`);
    return;
  }
  // refused because the account changed, or failed because it did (a token AniList no longer takes logs you out)
  if (err instanceof AccountChanged || changed()) { stop(job); return; }
  if (stopped) { if (e.seq === n) { lost.set(e, job); draw(); } return; } // sent before the change, failed after it
  if (e.seq !== n) return; // a newer change for this show is already on its way
  // put it back where its saved score says it belongs, so nothing looks rated that isn't (one AniList may have, from an
  // earlier change whose answer was lost, still counts as rated)
  queue = queue.filter(x => x !== e);
  done = done.filter(x => x.e !== e);
  const has = e.unsure !== undefined ? e.unsure : e.saved;
  if (has) done.unshift({ e, v: has }); else queue.unshift(e);
  draw();
  toast(`Couldn't save ${title(e.media)}: ${(err as Error).message}`);
  say(`${title(e.media)} wasn't saved.`);
}

function rate(v: number): void {
  if (changed()) { stop(); return; } // the page belongs to an account that's no longer signed in
  const e = queue.shift();
  if (!e) return;
  done.unshift({ e, v });
  draw();
  send(e, v);
  say(`Rated ${title(e.media)} ${label(v)}.`);
}
function undo(): void {
  if (changed()) { stop(); return; }
  const first = done[0];
  if (!first) return;
  // AniList may or may not have that score: find out before sending anything over it
  if (first.e.unsure !== undefined) { void undoUnsure(first); return; }
  const last = done.shift();
  if (!last) return;
  queue.unshift(last.e);
  draw();
  send(last.e, 0); // 0 = no score on AniList
  toast(`${title(last.e.media)} is back on the line.`);
  say('Undone.');
}
// Undo for a score AniList never confirmed. One fresh read of the show as this account (Check list), then: AniList has
// that score, so undo it as usual; it has none, so it was never saved and goes back in line with nothing sent; it has
// another (given somewhere else), so it is left as it is. A read that fails, or can't say, undoes nothing.
async function undoUnsure(x: { e: Entry; v: number }): Promise<void> {
  const { e } = x, id = e.media.id;
  if (checking.has(e)) return;
  checking.add(e);
  say(`Checking ${title(e.media)} with AniList first.`);
  const r = await checkList([id]);
  checking.delete(e);
  if (r.accountChanged || changed()) { stop(); return; }
  if (stopped || !done.includes(x) || e.unsure === undefined) return; // moved on meanwhile
  const score = r.list?.get(id)?.score;
  if (!r.list || typeof score !== 'number') { toast(`Couldn't check ${title(e.media)} with AniList, so nothing was undone. Try again in a moment.`); return; }
  e.unsure = undefined;
  done = done.filter(d => d !== x);
  if (score === x.v) { // saved after all: undo it as usual
    e.saved = score;
    queue.unshift(e);
    draw();
    send(e, 0);
    toast(`${title(e.media)} is back on the line.`);
    say('Undone.');
  } else if (!score) { // never saved: there is nothing to undo on AniList
    e.saved = 0;
    queue.unshift(e);
    draw();
    toast(`AniList never got your score for ${title(e.media)}, so nothing needed undoing. It's back on the line.`);
    say('Undone.');
  } else { // AniList has another score for it now, given somewhere else: left as it is, and not undoable from here
    e.saved = score;
    draw();
    toast(`AniList has ${label(score)} for ${title(e.media)}, given somewhere else, so it was left as it is.`);
    say(`${title(e.media)} kept AniList's ${label(score)}.`);
  }
}
function skip(): void {
  if (queue.length < 2) return;
  queue.push(queue.shift()!); // there are at least two
  draw();
  say('Skipped.');
}

page.addEventListener('click', ev => {
  const b = closest<HTMLButtonElement>(ev, 'button');
  if (!b || b.disabled) return;
  const { v, jump } = b.dataset;
  if ('reload' in b.dataset) location.reload();
  else if (stopped) return;
  else if (v) rate(+v);
  else if ('skip' in b.dataset) skip();
  else if ('undo' in b.dataset) undo();
  else if (jump) { queue.unshift(...queue.splice(+jump, 1)); draw(); say(''); }
});
addEventListener('keydown', ev => {
  // the target can be the window or the document, which have no closest()
  if (stopped || !steps.length || (ev.target as Partial<Element> | null)?.closest?.('input, textarea, select, dialog') || ev.altKey) return;
  const mod = ev.metaKey || ev.ctrlKey;
  if (mod && !ev.shiftKey && ev.key.toLowerCase() === 'z') { ev.preventDefault(); undo(); return; } // ⇧ is Redo, left alone
  if (mod || ev.repeat) return;
  const step = queue.length && steps.find(s => s.key === ev.key);
  if (step) rate(step.value);
  else if (ev.key === 's' || ev.key === 'S' || ev.key === 'ArrowRight') skip();
  else if (ev.key === 'u' || ev.key === 'U') undo();
});
// leaving while scores are still on their way would lose them (the Mac app asks through busy() instead)
addEventListener('beforeunload', ev => { if (pending) ev.preventDefault(); });
// Another tab logged in, out or as someone else (session.ts also starts the page over, unless you stay for the scores
// on their way): stop at once rather than when the next score's turn comes.
addEventListener('storage', () => { if (owner && changed()) stop(); });

boot().catch(err => fail(page, err));
