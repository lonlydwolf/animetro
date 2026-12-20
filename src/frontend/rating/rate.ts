// Rapid rating: one finished, unscored show at a time. Press a number and the next one pulls in.
// Scores save in the background, one after another, so fast rating can't trip AniList's rate limit or land
// out of order. A show goes back in line if AniList refused its score. One whose answer never came may be saved, so it
// isn't counted as rated or put back in line, is never sent again by itself, and is kept for checking
// (backend/library/unconfirmed.ts): it is listed under the line until Check list, or the one automatic check, finds out;
// undoing it asks AniList what it has first. Scores belong to the account the page was built for: if another tab signs in as
// someone else or signs out, the ones not sent yet are dropped, and the page stops and lists them instead of saving
// them anywhere.
import { me, identity, type Identity } from '../../backend/account/index.js';
import { title } from '../../backend/integrations/anilist/media.js';
import { prefs } from '../shell/prefs.js';
import { header } from '../shell/header.js';
import { $, closest } from '../shell/dom.js';
import { esc } from '../shell/escape.js';
import { FORMAT, plural } from '../shell/labels.js';
import { cover, tint, nsfw } from '../shell/cards.js';
import { toast, fail } from '../shell/messages.js';
import { reportSavesInFlight } from '../../platform/window.js';
import { foundOut } from '../library/plan.js';
import { toldHere } from '../library/notice.js';
import { changes, unscored, saveScore, checkList, AccountChanged, NotConfirmed, finishedOn, scale, type ScoreButton, type Rechecked, type Settled, type Unconfirmed, type Unscored } from '../../backend/library/index.js';
import { textOnly } from '../shell/brand.js';

// A show waiting for its score. seq numbers its saves; saved is the score AniList last confirmed (none: it had none);
// given is the last score from this page that AniList confirmed: saved may be another device's, which Undo leaves alone.
// unsure is the score of its latest save if AniList never confirmed it (0: an undo), until AniList is asked.
type Entry = Unscored & { seq?: number; saved?: number; given?: number; unsure?: number };
// One score on its way: n is its ticket (the entry's seq when it was given), at says in which order it was given here,
// since is the time it went out.
interface Job { e: Entry; v: number; n: number; at: number; since?: number }

header();
const page = $('#page');
let queue: Entry[] = [], done: { e: Entry; v: number }[] = [], steps: ScoreButton[] = [], saving: Promise<unknown> = Promise.resolve(), pending = 0;
// Who the page was built for, and what it gave up when that stopped being who is signed in: the scores still waiting
// (not sent yet), and for each show its latest score that wasn't saved (0: an undo). maybe: for each show, its latest
// score AniList never confirmed (listed while still unsure). results: what was found out about those, until the list is
// put away. sending: the one on its way now. checking: shows a check is asking about.
let owner: Identity | undefined, rider = '', waiting: Job[] = [], stopped = false, given = 0;
const lost = new Map<Entry, Job>(), maybe = new Map<Entry, Job>(), checking = new Set<Entry>();
const results = new Map<Entry, { at: number; said: string; again: boolean }>();
// late: what another read found out about a score while a check or a newer change for it here was on its way, for when
// that one doesn't find out itself or disagrees (learned()).
const late = new Map<Entry, Settled>();
// doubted: unconfirmed scores a check here found as sent, but couldn't go by (learned()). Hearing that one was saved says
// no more than that check did, however late: only a later check of this page's own that is answered can.
const doubted = new Set<Entry>();
let sending: Job | undefined;
const changed = (): boolean => { const now = identity(); return !owner || now?.riderId !== owner.riderId || now?.account !== owner.account; };

// Whether what a read settled is the latest score AniList never confirmed for the show, not one given before it.
const about = (e: Entry, c: Unconfirmed): boolean => { const job = maybe.get(e); return !!job && c.sent.score === job.v && c.at >= (job.since ?? Infinity); };
// What another read found AniList has for it meanwhile: null if it isn't on the list, undefined if none found out.
function heard(e: Entry): number | null | undefined {
  const s = late.get(e);
  late.delete(e);
  const now = s && e.unsure !== undefined && s.change.sent.score === e.unsure ? (s.now ? s.now.score ?? 0 : null) : undefined;
  return doubted.has(e) && now === e.unsure ? undefined : now;
}
// What AniList has for an unconfirmed score, from this page's own check (read: what it found, undefined if nothing) and
// any other read meanwhile; undefined if that can't be said. If another one settled the change while this one was on its
// way (Rechecked.meanwhile), which of the two saw the list last isn't known, so the one that isn't what was sent counts:
// that score isn't this page's, and nothing may be sent over it. If what the other one found isn't here yet (it may never
// come), or another tab gave the show a score meanwhile, having the score as sent doesn't say enough: it stays
// unconfirmed (doubted), and the next check or undo, asked after all that was over, can tell.
function learned(e: Entry, r: Rechecked, read: number | null | undefined): number | null | undefined {
  const sent = e.unsure, other = heard(e), { changes: known, settled } = r.meanwhile;
  const scores = known.filter(c => c.media === e.media.id && c.sent.score != null);
  // a change made and settled meanwhile is only known by its id: it may be about this show
  const given = scores.some(c => !about(e, c)) || [...settled].some(id => !known.some(c => c.id === id));
  const now = read === undefined || (read === sent && scores.length) ? other : read, sure = now !== undefined && !(now === sent && given);
  if (sure) doubted.delete(e); else doubted.add(e);
  return sure ? now : undefined;
}
// A newer change for the show is waiting or on its way, and decides what it ends up as: nothing to confirm yet.
const moving = (e: Entry): boolean => sending?.e === e || waiting.some(j => j.e === e);
const unsureJobs = (): Job[] => [...maybe.values()].filter(j => j.e.unsure !== undefined && !moving(j.e)).sort((a, b) => a.at - b.at);
// rated here, as far as anyone knows: confirmed, or on its way. One AniList never confirmed doesn't count.
const rated = (): { e: Entry; v: number }[] => done.filter(x => x.e.unsure === undefined || moving(x.e));

const label = (v: number): string | number => steps.find(s => s.value === v)?.label ?? v;
// one line instead of a key under every button: the keys are the numbers, except 0 for the tenth
const keysHint = () => (steps.length < 10 ? `Keys 1–${steps.length}`
  : steps[0]?.label === '1' ? 'Keys 1–9, and 0 for 10' : `Keys 1–9 for ${steps[0]?.label}–${steps[8]?.label}, and 0 for ${steps[9]?.label}`);
// screen readers hear what happened and which show is up now (the toast is for errors)
const say = (msg: string): void => { $('#rate-live').textContent = `${msg} ${queue[0] ? `Now: ${title(queue[0].media)}. ${queue.length} to rate.` : unsureJobs().length || [...results.values()].some(r => r.again) ? 'The line is empty.' : 'All rated.'}`; };
// The Mac app can't run beforeunload when its window closes or quits, so it asks before leaving while this is above 0.
const busy = (): void => reportSavesInFlight(pending);

async function boot(): Promise<void> {
  const user = await me();
  if (!user || !user.canWrite) {
    textOnly(); // asks you to connect or log in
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

const countHTML = (): string => {
  const n = rated().length, unsure = unsureJobs().length;
  return `<b>${queue.length}</b> to rate${n ? `<span> · ${n} rated now</span>` : ''}${unsure ? `<span> · ${unsure} to confirm</span>` : ''}`;
};
// The scores AniList never confirmed and what was found out about them, apart from the line and from the ones you rated.
function confirmHTML(): string {
  const unsure = unsureJobs(), busyNow = unsure.some(j => checking.has(j.e)), one = unsure.length === 1;
  const rows = [
    ...unsure.map(j => ({ at: j.at, e: j.e, said: j.v ? `Your ${label(j.v)} may or may not be saved.` : `Your undo may or may not be saved${j.e.saved ? `: AniList had ${label(j.e.saved)}` : ''}.`, again: false })),
    ...[...results].map(([e, r]) => ({ e, ...r })),
  ].sort((a, b) => a.at - b.at);
  return rows.length ? `<section class="rate-confirm" aria-labelledby="confirm-h">
      <div class="section-head"><h3 id="confirm-h">${unsure.length ? 'To confirm' : 'Checked'}</h3>${unsure.length
        ? `<button class="btn ghost" type="button" data-key="check" data-check${busyNow ? ' aria-disabled="true"' : ''}>${busyNow ? 'Checking…' : '↻ Check list'}</button>`
        : rows.some(r => !r.again) ? '<button class="btn ghost" type="button" data-key="check" data-away>Done</button>' : ''}</div>
      ${unsure.length ? `<p class="hint">AniList never confirmed ${one ? 'this one' : 'these'}. Checking only reads your list; nothing is sent again.</p>` : ''}
      <ul>${rows.map(r => `<li class="${nsfw(r.e.media).trim()}"><span><a data-key="show-${r.e.media.id}" href="anime.html?id=${r.e.media.id}">${esc(title(r.e.media))}</a> <small>${esc(r.said)}</small></span>${r.again
        ? `<button class="tag add" type="button" data-key="again-${r.e.media.id}" data-again="${r.e.media.id}">Rate again</button>` : ''}</li>`).join('')}</ul>
    </section>` : '';
}
const logHTML = (fresh: boolean): string => {
  const now = rated();
  return now.length ? `<section class="rate-log"><h3>Punched just now</h3><div>${now.slice(0, 12).map((x, i) => `
      <a href="anime.html?id=${x.e.media.id}" class="${fresh && i === 0 ? 'new' : ''}${nsfw(x.e.media)}" title="${esc(title(x.e.media))}" aria-label="${esc(`${title(x.e.media)}, rated ${label(x.v)}`)}"><img src="${cover(x.e.media)}" alt="" loading="lazy"><b>${esc(label(x.v))}</b></a>`).join('')}</div></section>` : '';
};
// The end of the line says every show has a score only when that is known.
function endHTML(): string {
  const n = rated().length, unsure = unsureJobs().length, missing = [...results.values()].filter(r => r.again).length;
  const rest = [unsure ? `${unsure === 1 ? "One show's score isn't" : `${unsure} shows' scores aren't`} confirmed yet: check below.` : '', missing ? `${missing === 1 ? "One score wasn't" : `${missing} scores weren't`} saved: you can rate ${missing === 1 ? 'it' : 'them'} again below.` : ''].filter(Boolean).join(' ');
  return `
      <p class="hint">${n ? `You rated ${n} ${n === 1 ? 'show' : 'shows'}. ` : ''}${rest || "Every show you've finished has a score."} Your scores sharpen the picks on For you.</p>
      <p><a class="btn" data-key="foryou" href="foryou.html">See what fits you</a> ${done.length ? '<button class="btn ghost" type="button" data-key="undo" data-undo>Undo last</button>' : ''}</p>`;
}
// What AniList has for the show that's up, when it has a score after all (an undo that wasn't saved).
const hasHTML = (e: Entry): string => (e.saved && e.unsure === undefined && !moving(e) ? `<p class="rate-has">AniList has ${esc(label(e.saved))} for it now.</p>` : '');
// The parts refresh() can redraw on their own, and what each one shows.
const parts = (): [id: string, html: string][] => [['#rate-count', countHTML()], ['#rate-confirm', confirmHTML()], ['#rate-log', logHTML(false)],
  queue[0] ? ['#rate-has', hasHTML(queue[0])] : ['#rate-end', endHTML()]];
let drawn = new Map<string, string>();
// Shows what became of a score without drawing the card again, so nothing moves under a rider who is still rating.
function refresh(): void {
  if (stopped) { draw(); return; }
  const put = (id: string, html: string): void => {
    if (drawn.get(id) === html) return;
    drawn.set(id, html);
    const el = $(id);
    const f = el.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
    el.innerHTML = html;
    if (f) (el.querySelector<HTMLElement>(`[data-key="${f.dataset['key']}"]`) ?? page.querySelector<HTMLElement>('#rate-confirm button, .rate-scale button, #rate-end .btn'))?.focus({ preventScroll: true });
  };
  for (const [id, html] of parts()) put(id, html);
  if (!queue[0]) return;
  const b = $<HTMLButtonElement>('[data-undo]'), had = document.activeElement === b;
  b.disabled = !done.length;
  if (had && b.disabled) page.querySelector<HTMLElement>('.rate-scale button')?.focus({ preventScroll: true });
}

// Redraw, keeping keyboard focus on the same control (or the first score button) if it was on this page.
function draw(): void {
  const f = page.contains(document.activeElement) ? document.activeElement as HTMLElement : null; // a button, or a link like the poster
  const again = f && (f.dataset.v ? `[data-v="${f.dataset.v}"]` : 'skip' in f.dataset ? '[data-skip]' : 'undo' in f.dataset ? '[data-undo]' : f.dataset['key'] ? `[data-key="${f.dataset['key']}"]` : null);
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
      <p class="rate-count" id="rate-count">${countHTML()}</p>
    </section>
    ${e && m ? `
    <div class="rate-stage"><article class="rate-card${nsfw(m)}" style="--c:${tint(m, 'var(--platform)')}">
      <a class="rate-poster" href="anime.html?id=${m.id}" title="Details"><img src="${cover(m, 'extraLarge')}" alt=""></a>
      <div class="rate-body">
        <p class="rate-meta">${esc([FORMAT[m.format ?? ''], m.seasonYear, (m.episodes ?? 0) > 1 ? `${m.episodes} episodes` : ''].filter(Boolean).join(' · '))}</p>
        <h2>${esc(title(m))}</h2>
        ${m.title?.romaji && m.title.romaji !== title(m) ? `<p class="rate-alt">${esc(m.title.romaji)}</p>` : ''}
        <p class="hint">Finished ${finishedOn(e).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}${m.averageScore ? ` · AniList average ${m.averageScore}%` : ''}</p>
        <div id="rate-has">${hasHTML(e)}</div>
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
    ${queue.length > 1 ? `<section class="rate-next"><h3>Next ${plural(queue.length - 1, 'stop')}</h3><div>${queue.slice(1, 11).map((x, i) => `
      <button type="button" class="${nsfw(x.media).trim()}" data-jump="${i + 1}" title="Rate ${esc(title(x.media))} now"><img src="${cover(x.media)}" alt="${esc(title(x.media))}" loading="lazy"></button>`).join('')}
      ${queue.length > 11 ? `<span>+${queue.length - 11}</span>` : ''}</div></section>` : ''}`
    : `<section class="rate-done">
      <span class="roundel" aria-hidden="true">終</span>
      <h2>End of the line</h2>
      <div id="rate-end">${endHTML()}</div>
    </section>`}
    <div id="rate-confirm">${confirmHTML()}</div>
    <div id="rate-log">${logHTML(true)}</div>`;
  drawn = new Map(parts());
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
  results.delete(e); // rated again: what was found out about the last one is history
  pending++;
  busy();
  saving = saving.then(async () => {
    if (!waiting.includes(job)) return; // dropped by stop() while it waited its turn (and already counted down)
    waiting = waiting.filter(j => j !== job);
    sending = job;
    try {
      // an undo given while its score was on its way, whose answer was then lost: find out first (sendUndo())
      if (!v && e.unsure && !await sendUndo(job)) return;
      // what AniList had for it as far as the page knows: nothing, or what it last confirmed (not known after a lost answer)
      const before = e.unsure === undefined ? e.saved ?? 0 : undefined;
      job.since = Date.now();
      await saveScore(e.media.id, v, owner, before === undefined ? {} : { before })
        // confirmed: what AniList has now, whatever an earlier change left unsure (scores go out one at a time)
        .then(() => { e.saved = e.given = v; e.unsure = undefined; }, err => { sending = undefined; failed(job, err); });
    } finally { pending--; sending = undefined; busy(); refresh(); }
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
  const read = r.list?.get(id)?.score, score = typeof read === 'number' ? read : undefined, now = learned(e, r, score);
  if (now === undefined || (now === sent && score === undefined)) { // this read can't say: the show stays rated
    if (now === sent) { e.unsure = undefined; e.saved = e.given = sent; } // saved, by another read
    queue = queue.filter(x => x !== e);
    done.unshift({ e, v: sent! });
    draw();
    toast(`Couldn't check ${title(e.media)} with AniList, so the undo wasn't sent. Try again in a moment.`);
    return false;
  }
  if (now !== 0 && now !== score) { // another score, found out about by another read
    queue = queue.filter(x => x !== e);
    elsewhere(e, now);
    return false;
  }
  e.unsure = undefined;
  e.saved = now;
  if (now === sent) { e.given = now; return true; }
  if (now) { // another score, given somewhere else: left as it is, and not on the line or undoable here
    queue = queue.filter(x => x !== e);
    draw();
    toast(`AniList has ${label(now)} for ${title(e.media)}, given somewhere else, so it was left as it is.`);
  }
  return false; // none: never saved, and already back on the line
}
// AniList has another score for it, given somewhere else (or it left the list): left as it is, so it is listed with what
// was found out, and is neither on the line nor undoable here. what: what became of the change that was on its way.
function elsewhere(e: Entry, now: number | null, what = ''): void {
  const said = found(e, now);
  draw();
  toast(`${title(e.media)}: ${said}${what}`);
  say(`${title(e.media)}: ${said}`);
}
function failed(job: Job, err: unknown): void {
  const { e, n } = job;
  // Sent, and AniList never said: it may be saved. Never "not saved", never put back in line as if it weren't, never
  // resent. The rider can go on rating; undoing it asks AniList first (undo()).
  if (err instanceof NotConfirmed) {
    e.unsure = job.v; // a newer change for this show, already on its way, can't take AniList's old score for granted
    late.delete(e);
    doubted.delete(e);
    maybe.set(e, job);
    if (e.seq !== n) return; // that newer change decides what it ends up as
    if (stopped || changed()) { if (stopped) draw(); else stop(); return; }
    toast(`AniList didn't confirm ${job.v ? `${title(e.media)}'s score` : `the undo for ${title(e.media)}`}, so it may or may not be saved. It's listed below to check; nothing is sent again by itself.`);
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
  const sent = e.unsure, now = heard(e); // what another read found out about the earlier change
  if (now !== undefined && now !== 0 && now !== sent) { elsewhere(e, now, ` ${job.v ? `Your ${label(job.v)}` : 'Your undo'} wasn't saved: ${(err as Error).message}`); return; }
  if (now !== undefined) { e.unsure = undefined; e.saved = now ?? 0; if (now === sent) e.given = sent; }
  const has = e.unsure !== undefined ? e.unsure : e.saved;
  // another device's score isn't this page's to undo: back on the line, which says AniList has it
  if (has && (e.unsure !== undefined || has === e.given)) done.unshift({ e, v: has }); else queue.unshift(e);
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
  if (checking.has(e)) { toast(`Still checking ${title(e.media)} with AniList.`); return; }
  checking.add(e);
  refresh();
  say(`Checking ${title(e.media)} with AniList first.`);
  const r = await checkList([id]);
  checking.delete(e);
  if (r.accountChanged || changed()) { stop(); return; }
  if (stopped) return;
  refresh();
  if (!done.includes(x) || e.unsure === undefined) return; // moved on meanwhile
  const read = r.list?.get(id)?.score, score = typeof read === 'number' ? read : undefined, now = learned(e, r, score);
  if (now === undefined) { toast(`Couldn't check ${title(e.media)} with AniList, so nothing was undone. Try again in a moment.`); return; }
  if (now !== score || score === undefined) { // another read found out, and this one didn't or says otherwise
    const said = found(e, now);
    refresh();
    toast(`${title(e.media)}: ${said} Nothing was undone.`);
    return;
  }
  e.unsure = undefined;
  done = done.filter(d => d !== x);
  if (score === x.v) { // saved after all: undo it as usual
    e.saved = e.given = score;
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
// What a fresh read found out about a score (or an undo, 0) AniList never confirmed: `now` is the score it has, null if
// the show isn't on the list any more. Saved: it counts as rated. Not saved: it isn't, and Rate again puts it back on
// the line; nothing does that by itself. Another score, or an undo that wasn't saved: left as AniList has it. The show
// that's up never changes under the rider for any of it.
function found(e: Entry, now: number | null): string {
  const v = e.unsure ?? 0, saved = now === v, at = maybe.get(e)?.at ?? 0;
  late.delete(e);
  e.unsure = undefined;
  e.saved = now ?? 0;
  if (saved) e.given = v; else done = done.filter(x => x.e !== e);
  const said = v ? foundOut({ change: { sent: { score: v } }, outcome: saved ? 'saved' : now === 0 ? 'not-saved' : 'differs', now: now === null ? null : { score: now } }, label)
    : saved ? 'Undone: AniList has no score for it.' : now === null ? "It isn't on your list any more, so there is no score to undo." : `Not undone: AniList has ${label(now)} for it.`;
  results.set(e, { at, said, again: !!v && now === 0 });
  return said;
}
// Check list for every score still to confirm: one fresh read as this account, which sends nothing. The rider can go on
// rating meanwhile; a show given another score since is left to that one.
async function checkScores(): Promise<void> {
  const asked = unsureJobs().filter(j => !checking.has(j.e)).map(({ e }) => ({ e, seq: e.seq }));
  if (!asked.length) return;
  for (const { e } of asked) checking.add(e);
  refresh();
  $('#rate-live').textContent = 'Checking your list.';
  const r = await checkList(asked.map(x => x.e.media.id));
  for (const { e } of asked) checking.delete(e);
  if (r.accountChanged || changed()) { stop(); return; }
  if (stopped) return;
  const said: string[] = [];
  let left = 0;
  for (const { e, seq } of asked) {
    if (e.seq !== seq || e.unsure === undefined) continue;
    const entry = r.list?.get(e.media.id), read = !r.list ? undefined : entry ? entry.score : null;
    const score = learned(e, r, entry && typeof read !== 'number' ? undefined : read);
    if (score === undefined) { left++; continue; }
    said.push(`${title(e.media)}: ${found(e, score)}`);
  }
  refresh();
  const still = left ? `Couldn't check ${left === 1 ? 'one score' : `${left} scores`} just now, so ${left === 1 ? 'it' : 'they'} may or may not be saved. Try again in a moment.` : '';
  if (said.length > 1 || (said.length && still)) toast([`Checked ${said.length} ${said.length === 1 ? 'score' : 'scores'}.`, still].filter(Boolean).join(' '));
  else toast(said[0] ?? (still || 'Nothing is left to check.'));
  $('#rate-live').textContent = [...said, still].filter(Boolean).join(' ');
}
// Found out about by the one automatic check or another read, here or in another tab. A show a check here is asking
// about, or with a newer change on its way, waits for that (late).
changes.on({ settled: s => {
  if (stopped || !owner || changed() || s.change.rider !== owner.riderId) return;
  const e = [...maybe.keys()].find(x => x.media.id === s.change.media), score = s.now ? s.now.score : null;
  if (!e || e.unsure === undefined || !about(e, s.change)) return;
  toldHere(s);
  if (score === undefined) return;
  if (checking.has(e) || moving(e)) { late.set(e, s); return; }
  if (doubted.has(e) && score === e.unsure) return; // a check here couldn't go by that: only its next one can tell
  const said = found(e, s.now ? score ?? 0 : null);
  refresh();
  $('#rate-live').textContent = `${title(e.media)}: ${said}`;
} });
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
  else if ('check' in b.dataset) { if (changed()) stop(); else void checkScores(); }
  else if ('away' in b.dataset) { // one that still has no score stays, with its Rate again
    for (const [e, r] of results) if (!r.again) results.delete(e);
    draw();
  }
  else if (b.dataset['again']) {
    const e = [...results.keys()].find(x => x.media.id === Number(b.dataset['again']));
    if (!e) return;
    results.delete(e);
    queue.unshift(e);
    draw();
    page.querySelector<HTMLElement>('.rate-scale button')?.focus({ preventScroll: true });
    say(`${title(e.media)} is back on the line.`);
  }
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
