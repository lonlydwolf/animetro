import type { Rider } from '../../backend/integrations/anilist/types.js';
import { me } from '../../backend/account/index.js';
import { title } from '../../backend/integrations/anilist/media.js';
import { prefs } from '../shell/prefs.js';
import { header } from '../shell/header.js';
import { $, $maybe, closest } from '../shell/dom.js';
import { esc } from '../shell/escape.js';
import { count, countdown, minutes, plural } from '../shell/labels.js';
import { kodama, emptyState } from '../shell/kodama.js';
import { cover, tint, nsfw } from '../shell/cards.js';
import { toast, fail } from '../shell/messages.js';
import { remaining, fit, ago, nextDeparture, type NextDeparture, type Remaining } from '../../backend/episodes/index.js';
import { chime, soundOn, setSound } from '../shell/chime.js';
import { recapOn, setRecap } from '../episodes/recap.js';
import { holdFocus, refocus, type FocusHold } from './focus.js';
import { refreshes } from './refresh.js';
import { changes, openChanges, saveChecked, setsEntry, nextEpisode, markCompleted, watchingLists, watchPending, type Fields, type Settled, type Unconfirmed, type WatchEntry, type WatchLists } from '../../backend/library/index.js';
import { checkEntry, describeEntry, foundOut, mayBe, notSaved, alsoFound, overtaken } from '../library/plan.js';
import { toldHere } from '../library/notice.js';
import { textOnly } from '../shell/brand.js';

header();
const page = $('#page');
let user: Rider | null = null, riding: WatchEntry[] = [], planning: WatchEntry[] = [], paused: WatchEntry[] = [], budget = 0;
const pending = new Set<number>(); // shows with a save on its way; their buttons stay off across redraws
// the show just completed here: Journey complete stays at the top until closed or the page is left
let arrived: { id: number; name: string; eps: number; minutes: number } | null = null;
let saves = 0; // +1 saves (and checks) started; a refresh that overlaps one is dropped, its data may predate it
// Changes AniList never confirmed: the shows with one open as the page last drew them, and what was found out about
// those that weren't saved as you set them (kept on the card until you change the show again).
let open = new Map<number, Unconfirmed>(), drawn = false, outdated = false;
// again: two reads disagreed about it, or a save was held back, so the card offers Check list as if it were still open.
const notes = new Map<number, { change: string; said: string; again?: true }>();
const late = new Map<number, Settled>(); // found out about by another read while a save or check of the show was on its way
let loading: Promise<unknown> = Promise.resolve(); // the lists being asked for, which say what cards there are

// 18+ titles stay hidden unless 18+ is on
const shown = (list: WatchEntry[]): WatchEntry[] => list.filter(e => !e.media.isAdult || prefs.adult());

async function boot(): Promise<void> {
  user = await me();
  if (!user) { welcome(); return; }
  apply(await load());
  render();
}

// asked fresh every time (backend/library): other apps update AniList while you watch
const load = (): Promise<WatchLists> => {
  const lists = watchingLists(user?.id);
  loading = lists.catch(() => {});
  return lists;
};

function apply(d: WatchLists): void {
  riding = shown(d.riding);
  planning = shown(d.planning);
  paused = shown(d.paused); // most recently paused first
  for (const [id, n] of notes) if (n.again) notes.delete(id); // these lists are newer than both reads
}

// Keeping Home current: ask AniList again after you've been away a while, or when a countdown reaches zero.
// The shown data stays up while it loads (no loading screen), and the redraw keeps your scroll, focus and typing.
const editing = (): boolean => { const a = document.activeElement as HTMLElement | null; return !!a && page.contains(a) && (a.isContentEditable || a.matches('input, textarea, select')); };
const live = refreshes({
  load, show: d => { apply(d); redraw(); }, saves: () => saves, busy: () => !user || pending.size > 0, editing,
  ats: () => [...page.querySelectorAll<HTMLElement>('[data-at]')].map(el => Number(el.dataset['at'])),
});

function redraw(): void {
  const y = scrollY, f = page.contains(document.activeElement) ? document.activeElement : null, key = f && focusKey(f);
  const typed = [...page.querySelectorAll<HTMLInputElement>('input[id], textarea[id], select[id]')].map(el => [el.id, el.value] as const);
  render();
  for (const [id, v] of typed) { const el = document.getElementById(id) as HTMLInputElement | null; if (el && el.value !== v) el.value = v; } // what you typed, as you typed it
  if (key) page.querySelector<HTMLElement>(key)?.focus({ preventScroll: true });
  scrollTo(0, y);
}

const away = (ev: Event): void => { if (ev.type !== 'blur' || ev.target === window) live.hide(); };
const back = (ev: Event): void => { if (ev.type !== 'focus' || ev.target === window) live.back(); };
document.addEventListener('visibilitychange', ev => (document.hidden ? away : back)(ev));
window.addEventListener('blur', away);
window.addEventListener('focus', back);
// done typing: show what arrived meanwhile. Wait a tick: leaving a field fires change and focusout before focus lands
// on the next control, and redrawing then would replace the control focus is moving to.
const settle = () => setTimeout(() => { live.settle(); if (outdated) refreshCards(); });
page.addEventListener('focusout', settle);
page.addEventListener('change', settle);

// What AniList has for a show on the platform now (null: not on your list): its card shows it, or leaves. A fresh read
// also says when the entry last changed; a change of yours found saved changed it when it went out (`saved`, in ms).
// Either keeps Next departure on the show you watched most recently.
function learn(id: number, now: (Fields & { updatedAt?: number | null }) | null | undefined, saved?: number): void {
  const e = riding.find(x => x.media.id === id);
  if (!e) return;
  if (now?.status === 'CURRENT' || now?.status === 'REPEATING') Object.assign(e, { status: now.status, progress: now.progress ?? 0 });
  else { riding = riding.filter(x => x !== e); return; }
  if (typeof now.updatedAt === 'number' && Number.isFinite(now.updatedAt)) e.updatedAt = now.updatedAt;
  else if (saved !== undefined) e.updatedAt = Math.max(e.updatedAt ?? 0, Math.floor(saved / 1000));
}
// What another read found out while the card's own save or check was on its way, for when that one didn't find out.
function catchUp(id: number): string | undefined {
  const s = late.get(id);
  late.delete(id);
  if (!s) return undefined;
  learn(id, s.now, s.outcome === 'saved' ? s.change.at : undefined);
  if (s.outcome !== 'saved') notes.set(id, { change: s.change.id, said: foundOut(s) });
  return foundOut(s);
}
// Redraws for a change that was settled, or is open, since the page was drawn; once you're done typing.
function refreshCards(): void {
  outdated = editing();
  if (!outdated && drawn) redraw();
}
// Whether a card shows what was found out about this change (a newer one that's open shows instead: ride()).
const cardSays = (id: number, change: string): boolean => riding.some(e => e.media.id === id) && notes.get(id)?.change === change && !openChanges().has(id);
// A fresh read found out about one of your changes: this page's own lists, or the one automatic check, here or in
// another tab. A show with a save or a check of its own on its way waits for that (catchUp()).
changes.on({ settled: s => {
  const id = s.change.media, m = riding.find(x => x.media.id === id)?.media;
  if (s.change.rider !== user?.id || !setsEntry(s.change)) return;
  if (pending.has(id)) { toldHere(s); late.set(id, s); return; }
  const odd = !!notes.get(id)?.again; // the card already can't say which check saw the list last: only its own next one can
  if (odd) notes.set(id, { change: s.change.id, said: alsoFound(s), again: true });
  else if (s.outcome === 'saved') notes.delete(id); else notes.set(id, { change: s.change.id, said: foundOut(s) });
  // the lists that found out may still be on their way to the page: its card says it only if it has one then
  toldHere(s, async () => {
    await loading;
    await new Promise(r => setTimeout(r)); // and drawn
    return cardSays(id, s.change.id);
  });
  if (!m) return;
  if (odd) { refreshCards(); return; }
  learn(id, s.now, s.outcome === 'saved' ? s.change.at : undefined);
  // a show that leaves the platform takes its card along: then the notice says it, unless nobody is told by one
  if (drawn && (riding.some(x => x.media.id === id) || s.outcome === 'saved' || !s.auto)) toast(`${title(m)}: ${foundOut(s)}`);
  refreshCards();
} });

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Riding the last train' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

type Row = { e: WatchEntry; r: Remaining };
// Ready to watch, in its order: last episodes first, then the shortest way to the finish
const readyOf = (rows: Row[]): Row[] => rows.filter(x => x.r.left > 0 || !x.r.airing)
  .sort((a, b) => Number(b.r.last) - Number(a.r.last) || a.r.minutes - b.r.minutes);
// Next departure: the show you watched most recently with an episode out (ties keep Ready to watch's order), and with a
// time picked, the most recent whose next episode fits. null: nothing is out to watch, and Home stays as it was.
const departure = (): { pick: NextDeparture<WatchEntry> | null } | null =>
  nextDeparture(readyOf(riding.map(e => ({ e, r: remaining(e) }))).map(x => x.e), budget >= 10 ? budget : 0);
const BUDGETS = [[30, '30 min'], [60, '1 hour'], [120, '2 hours'], [180, 'Movie night, 3h'], [420, 'Long flight, 7h']] as const;
const chips = (): string => `
      <div class="fit-chips">
        ${BUDGETS.map(([m, l]) => `<button class="tag" data-fit="${m}" aria-pressed="${budget === m}">${l}</button>`).join('')}
        <label class="fit-custom"><input type="number" min="10" max="2000" step="5" id="fit-min" placeholder="Minutes" value="${budget && !BUDGETS.some(([m]) => m === budget) ? budget : ''}"><span>min</span></label>
      </div>`;

function render(): void {
  const u = user;
  if (!u) return; // nobody signed in: welcome() drew the page
  open = openChanges();
  drawn = true;
  const rows = riding.map((e): Row => ({ e, r: remaining(e) }));
  const ready = readyOf(rows), dep = departure();
  // airing shows with nothing known to be out; ones AniList has no schedule for go last
  const at = (x: Row) => x.e.media.nextAiringEpisode?.airingAt ?? Infinity;
  const waiting = rows.filter(x => x.r.left === 0 && x.r.airing).sort((a, b) => at(a) - at(b));
  const today = waiting.filter(x => at(x) - Date.now() / 1000 < 86400).length;
  const left = ready.reduce((a, x) => a + x.r.minutes, 0);
  // a length AniList doesn't have is a guess (backend/episodes): what counts one says "about", and how many it guessed
  const guessed = ready.filter(x => x.r.estimated).length;
  const sum = left ? ` (${guessed ? 'about ' : ''}${minutes(left)} of episodes${guessed ? `, ${guessed} ${plural(guessed, 'length')} estimated` : ''})` : '';

  page.innerHTML = `
    <section class="home-hero">
      <p class="hint" style="margin:0">${greeting()},</p>
      <h1 style="--n:${u.name.length}">${esc(u.name)}</h1>
      <p class="head-pills" style="margin:10px 0 0">
        <button class="tag sound" id="recaps" aria-pressed="${recapOn()}" title="Recap where you stopped on shows you're watching, not just paused ones">${recapOn() ? 'Recaps on' : 'Recaps off'}</button>
        <button class="tag sound" id="sound" aria-pressed="${soundOn()}">${soundOn() ? 'Chimes on' : 'Chimes off'}</button></p>
      <p class="home-sum">${riding.length ? `${ready.length} ready to watch${sum} · ${waiting.length} waiting for new episodes${today ? `, ${today} arriving today` : ''}` : 'Nothing on your Watching list yet.'}</p>
    </section>

    ${arrived ? `<section class="journey-done" aria-labelledby="done-h">
      ${kodama('point', 200)}
      <div>
        <h2 id="done-h">Journey complete</h2>
        <p class="done-name">${esc(arrived.name)}</p>
        <p class="hint">${count(arrived.eps, 'episode')}${arrived.minutes ? ` · ${minutes(arrived.minutes)} ridden` : ''}</p>
        <p class="done-actions"><a class="btn" href="tickets.html?share=${arrived.id}">Share ticket</a><button class="btn ghost" type="button" id="done-close">Done</button></p>
      </div>
    </section>` : ''}

    ${dep ? `<section class="departure" aria-labelledby="dep-h">
      <h2 id="dep-h">Next departure</h2>
      <div id="dep" aria-live="polite" data-key="${depKey(dep.pick)}">${departureCard(dep.pick)}</div>
      <div class="dep-time" role="group" aria-labelledby="dep-ask">
        <p id="dep-ask">How much time do you have?</p>${chips()}
        <p class="dep-plan" id="plan-link"></p>
      </div></section>` : ''}

    ${ready.length ? `<section>
      <div class="section-head"><h2 id="ready-h" tabindex="-1">Ready to watch</h2></div>
      <div class="rides">${ready.map(ride).join('')}</div></section>` : ''}

    ${waiting.length ? `<section>
      <div class="section-head"><h2 id="waiting-h" tabindex="-1">Waiting at the platform</h2><a href="departures.html">Full board</a></div>
      <p class="hint">${waiting.some(x => x.r.unknown) ? 'These are the next episodes on their way. Shows with no schedule on AniList may have new ones out already.' : "You're caught up. These are the next episodes on their way."}</p>
      <div class="rides">${waiting.map(ride).join('')}</div></section>` : ''}

    ${paused.length ? `<section>
      <div class="section-head"><h2 id="paused-h" tabindex="-1">Paused at the platform</h2><span class="hint" style="margin:0">${paused.length} waiting for you</span></div>
      <div class="paused">${paused.slice(0, 8).map(e => `
        <a class="paused-stop${nsfw(e.media)}" href="anime.html?id=${e.media.id}&recap=1" style="--c:${tint(e.media, 'var(--platform)')}">
          <img src="${cover(e.media)}" alt="" loading="lazy">
          <span><b>${esc(title(e.media))}</b><small>Stopped at ep ${e.progress}${e.updatedAt ? ` · ${ago(e.updatedAt)}` : ''}</small><em>Reboard ↩</em></span>
        </a>`).join('')}</div>
      ${paused.length > 8 ? `<p class="hint">${paused.length - 8} more on your Paused list.</p>` : ''}</section>` : ''}

    ${!riding.length && !paused.length ? `<section>${emptyState('No journeys yet', 'Pick a series to start your map.')}</section>`
      : !riding.length ? `<section><p class="empty">Start something from <a href="foryou.html">For you</a> or <a href="search.html">Discover</a>, and it will show up here.</p></section>` : ''}

    ${dep ? `<section id="plan"${budget >= 10 ? '' : ' hidden'}>
      <div class="section-head"><h2 id="plan-h" tabindex="-1">Got some time?</h2></div>
      <p class="hint">Animetro fills the time you picked from what you're watching (closest to finishing first), then the best-rated shows on your Planning list.</p>
      <div id="fit"></div>
    </section>` : `<section>
      <div class="section-head"><h2 id="plan-h" tabindex="-1">Got some time?</h2></div>
      <p class="hint">Pick how long you have. Animetro fills it from what you're watching (closest to finishing first), then the best-rated shows on your Planning list.</p>${chips()}
      <div id="fit"></div>
    </section>`}`;

  $maybe('#done-close')?.addEventListener('click', () => {
    arrived = null;
    render();
    const h = $maybe('.home-hero h1'); // focus was on Done, which is gone
    h?.setAttribute('tabindex', '-1');
    h?.focus();
  });
  $maybe('#recaps')?.addEventListener('click', () => {
    setRecap(!recapOn());
    render();
    toast(recapOn() ? 'Recaps on: shows you\'re watching get a recap of where you stopped.' : 'Recaps off: only paused shows get one.');
    $maybe('#recaps')?.focus();
  });
  $maybe('#sound')?.addEventListener('click', e => {
    const b = e.target as HTMLElement;
    setSound(!soundOn());
    b.textContent = soundOn() ? 'Chimes on' : 'Chimes off';
    b.setAttribute('aria-pressed', String(soundOn()));
    if (soundOn()) chime('done');
  });
  showFit();
}

// The suggestion itself: what to watch, how long it is, and where to go from it. Episode details and Watch order only
// go to a page; Mark watched is the card's +1 (clicked()). When nothing fits the time you picked, it says so.
const depKey = (pick: NextDeparture<WatchEntry> | null): string => (pick ? `${pick.entry.media.id}:${pick.episode}` : `none:${budget}`);
function departureCard(pick: NextDeparture<WatchEntry> | null): string {
  if (!pick) return `
        <div class="dep dep-none"><div class="dep-body">
          <p class="dep-title">Nothing fits in ${minutes(budget)}.</p>
          <p class="dep-meta">Every next episode on your Watching list runs longer. Pick more time to see one.</p></div></div>`;
  const { entry: e, episode, minutes: length, last } = pick, m = e.media, canWrite = !!user?.canWrite;
  const unsure = canWrite ? open.get(m.id) : undefined, note = notes.get(m.id), off = pending.has(m.id) ? ' disabled' : '', ask = unsure || (canWrite && note?.again);
  return `
        <div class="dep${nsfw(m)}" style="--c:${tint(m, 'var(--platform)')}" data-id="${m.id}">
          <img class="dep-cover" src="${cover(m)}" alt="">
          <div class="dep-body">
            <p class="dep-title">${esc(title(m))}</p>
            <p class="dep-meta">Episode ${episode}${length ? ` · About ${minutes(length)}` : ''}${last ? ' · <b>Last episode</b>' : ''}</p>
            ${ask ? `<p class="unsure">${esc(unsure ? mayBe(unsure.sent) : note?.said)} <button class="tag" data-check${off}>↻ Check list</button></p>` : ''}
            <p class="dep-actions"><a class="tag" href="anime.html?id=${m.id}&tab=episodes">Episode details</a><a class="tag" href="line.html?id=${m.id}">Watch order</a>${canWrite && !ask ? `<button class="tag add" data-plus${off}>Mark watched</button>` : ''}</p>
          </div></div>`;
}
// A time picked or cleared: the suggestion changes in place (screen readers hear it), the rest of the page stays.
function showDeparture(): void {
  const el = $maybe('#dep'), dep = el && departure();
  if (!el || !dep || el.dataset['key'] === depKey(dep.pick)) return;
  el.dataset['key'] = depKey(dep.pick);
  el.innerHTML = departureCard(dep.pick);
}

function ride({ e, r }: Row): string {
  const m = e.media, total = m.episodes, next = m.nextAiringEpisode, progress = e.progress ?? 0, canWrite = !!user?.canWrite;
  const pct = total ? Math.min(100, (progress / total) * 100) : r.out ? (progress / r.out) * 100 : 0;
  const time = `${r.estimated ? 'about ' : ''}${minutes(r.minutes)}`;
  const status = r.last ? '<b class="last-ep">Last episode!</b>'
    : r.left > 1 ? `${r.left} episodes ${r.airing ? 'ready' : 'left'} · ${time}`
    : r.left === 1 && r.out === 1 ? `One sitting · ${time}`
    : r.left === 1 ? `1 episode ready · ${time}`
    : r.unknown ? 'Airing · no schedule on AniList'
    : m.status === 'NOT_YET_RELEASED' ? 'Not aired yet'
    : r.airing ? 'Caught up'
    : 'Every episode watched';
  const unsure = canWrite ? open.get(m.id) : undefined, note = notes.get(m.id), off = pending.has(m.id) ? ' disabled' : '', ask = unsure || (canWrite && note?.again);
  const canPlus = canWrite && !ask && (r.more || (!r.airing && total && progress < total));
  return `
    <div class="ride${r.last ? ' is-last' : ''}${nsfw(m)}" style="--c:${tint(m, 'var(--platform)')}" data-id="${m.id}">
      <a class="ride-cover" href="anime.html?id=${m.id}"><img src="${cover(m)}" alt="" loading="lazy"></a>
      <div class="ride-body">
        <a class="ride-title" href="line.html?id=${m.id}">${esc(title(m))}</a>
        <div class="bar"><i style="width:${pct}%"></i></div>
        <p class="ride-status">Ep ${e.progress}${total ? ` / ${total}` : ''} · ${status}</p>
        ${r.estimated ? `<p class="ride-note">Length unknown, assumed ${r.length} min${r.out === 1 ? '' : ' an episode'}</p>` : ''}
        ${next ? `<p class="ride-next">Ep ${next.episode} airs in <b data-at="${next.airingAt}">${countdown(next.airingAt - Date.now() / 1000)}</b></p>` : ''}
        ${ask ? `<p class="unsure">${esc(unsure ? mayBe(unsure.sent) : note?.said)} <button class="tag" data-check${off}>↻ Check list</button></p>` : note ? `<p class="unsure">${esc(note.said)}</p>` : ''}
        ${!r.left && !r.airing && canWrite && !ask && e.status !== 'COMPLETED' ? `<button class="tag add" data-complete${off}>Mark completed</button>` : ''}
        ${recapOn() && progress > 0 ? `<a class="ride-recap" href="anime.html?id=${m.id}&recap=1">Recap ↩</a>` : ''}
      </div>
      ${canPlus ? `<button class="ride-plus" data-plus aria-label="Watched episode ${progress + 1}"${off}>+1</button>` : ''}
    </div>`;
}

// What to focus after a redraw: the same control, found again by what it is and which show it belongs to.
function focusKey(el: Element): string | null {
  if (el.id) return `#${CSS.escape(el.id)}`;
  const card = el.closest<HTMLElement>('.ride');
  const box = card ? `.ride[data-id="${card.dataset['id']}"] ` : el.closest('.dep') ? '.dep ' : el.closest('.fit-list') ? '.fit-list ' : el.closest('.paused') ? '.paused ' : '';
  const attr = ['data-plus', 'data-complete', 'data-check', 'data-fit'].find(a => el.hasAttribute(a));
  const value = attr && el.getAttribute(attr);
  if (attr) return `${box}[${attr}${value ? `="${CSS.escape(value)}"` : ''}]`;
  if (el.matches('a[href]')) return `${box}a[href="${CSS.escape(el.getAttribute('href') ?? '')}"]`;
  return null;
}

// A card that leaves Home (its show completed) takes the focused control with it. Focus goes to the card after it, else
// the one before (by title, which every card has), else the heading of its section or of the next one there is. Read
// just before the redraw. Focus moved meanwhile stays where it was put, or comes back to that control after the redraw.
const HEADINGS = ['#ready-h', '#waiting-h', '#paused-h', '#plan-h'];
function leaving(hold: FocusHold, id: number): string[] {
  const card = page.querySelector(`.ride[data-id="${id}"]`);
  const at = (el: Element | null | undefined): string[] => (el instanceof HTMLElement && el.matches('.ride') ? [`.ride[data-id="${el.dataset['id']}"] .ride-title`] : []);
  const own = HEADINGS.findIndex(h => card?.closest('section')?.querySelector(h));
  const near = [...at(card?.nextElementSibling), ...at(card?.previousElementSibling), ...HEADINGS.slice(Math.max(0, own))];
  const to = hold.settle(focusKey, near);
  return to.length ? [...to, ...near] : to; // a control you moved to on the leaving card goes with it
}

page.addEventListener('click', ev => void clicked(ev));
// A show's buttons sit on its own card and, when it's the one suggested, on the Next departure card. Focus goes back to
// the card that was used: the show's own, or the Next departure, whichever show that suggests by then.
const cardAt = (card: HTMLElement, id: number): { at: string; last: string } =>
  (card.matches('.dep') ? { at: '.dep', last: 'a' } : { at: `.ride[data-id="${id}"]`, last: '.ride-title' });
const buttonsOf = (id: number): string => `:is(.ride, .dep)[data-id="${id}"] :is([data-plus], [data-complete])`;
// Check list on a card: one fresh read of the show, which sends nothing (checkEntry()).
async function check(id: number, button: HTMLButtonElement, card: HTMLElement): Promise<void> {
  const m = riding.find(x => x.media.id === id)?.media;
  if (!m || pending.has(id)) return;
  pending.add(id);
  late.delete(id);
  saves++;
  const hold = holdFocus(document, page, button);
  button.disabled = true;
  const r = await checkEntry(id, () => late.get(id));
  late.delete(id);
  if (r.entry !== undefined) { learn(id, r.entry, r.settled?.outcome === 'saved' ? r.settled.change.at : undefined); notes.delete(id); }
  if (r.again) notes.set(id, { change: '', said: r.said, again: true });
  else if (r.settled && r.settled.outcome !== 'saved') notes.set(id, { change: r.settled.change.id, said: r.said });
  toast(`${title(m)}: ${r.said}`);
  const { at, last } = cardAt(card, id), to = hold.settle(focusKey, ['[data-check]', '[data-plus]', '[data-complete]', last].map(s => `${at} ${s}`));
  pending.delete(id);
  redraw();
  refocus(page, to);
}
// +1 (Mark watched on the Next departure), Complete, and the time-budget chips
async function clicked(ev: Event): Promise<void> {
  const card = closest(ev, '.ride, .dep');
  const plus = closest<HTMLButtonElement>(ev, '[data-plus]'), done = closest<HTMLButtonElement>(ev, '[data-complete]');
  const button = plus || done;
  const again = closest<HTMLButtonElement>(ev, '[data-check]');
  if (card && again) { await check(Number(card.dataset['id']), again, card); return; }
  if (card && button) {
    const e = riding.find(x => x.media.id === Number(card.dataset['id'])), m = e?.media;
    if (!e || !m || pending.has(m.id)) return;
    const change = done ? markCompleted(e, m) : nextEpisode(e, m);
    if (!change) return; // +1 past the final episode
    pending.add(m.id);
    late.delete(m.id);
    saves++;
    notes.delete(m.id);
    const { progress } = change, finished = change.status === 'COMPLETED', hold = holdFocus(document, page, button);
    let saved: boolean;
    page.querySelectorAll<HTMLButtonElement>(buttonsOf(m.id)).forEach(b => (b.disabled = true));
    // the card shows your entry as it was when the page loaded: saved only if AniList still has it like that
    const r = await saveChecked([{ id: m.id, seen: e, change }]);
    if (r.saved.has(m.id)) {
      e.progress = progress;
      e.updatedAt = r.saved.get(m.id)?.updatedAt ?? Math.floor(Date.now() / 1000); // just watched: the most recent now
      if (finished) {
        const kept = card.matches('.dep'); // the Next departure stays (with the next show), so focus stays in it
        chime('done');
        toast(`End of the line! ${title(m)} completed.`);
        arrived = { id: m.id, name: title(m), eps: progress, minutes: progress * (m.duration ?? 0) };
        page.querySelector(`.ride[data-id="${m.id}"]`)?.classList.add('arrived');
        // the card stays locked through its exit: a second click here would log past the final episode
        setTimeout(() => {
          const to = kept ? hold.settle(focusKey, ['.dep [data-plus]', '.dep a', '.ride-title']) : leaving(hold, m.id);
          riding = riding.filter(x => x !== e);
          pending.delete(m.id);
          render();
          refocus(page, to);
          page.querySelector('.journey-done')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); // it opens above where you were
        }, 900);
        return;
      }
      chime('tick');
      toast(`Episode ${progress} logged`);
      saved = true;
    } else if (r.changed.has(m.id)) {
      // logged somewhere else meanwhile: show it as it is now, and log nothing
      const now = r.changed.get(m.id);
      learn(m.id, now);
      toast(`${title(m)} changed somewhere else: ${describeEntry(now)} now. Nothing was logged.`);
      saved = true; // redraw from it
    } else if (r.held.length) { // another tab changed or checked it meanwhile
      const other = late.get(m.id), said = overtaken(other, e);
      late.delete(m.id);
      notes.set(m.id, { change: other?.change.id ?? '', said, again: true });
      toast(`${title(m)}: ${said}`);
      saved = true;
    } else {
      const said = catchUp(m.id); // about an earlier change
      toast([said && `${title(m)}: ${said}`, notSaved(r, change)].filter(Boolean).join(' '));
      saved = !!said || r.unconfirmed.length > 0; // the card shows what was found out, or offers Check list
    }
    // read focus just before the redraw; the clicked control falls back to the nearest one left on its card
    // (an airing show that just caught up loses its +1)
    const { at, last } = cardAt(card, m.id);
    const to = hold.settle(focusKey, [`${at} ${plus ? '[data-plus]' : '[data-complete]'}`, `${at} [data-plus]`, `${at} [data-complete]`, `${at} [data-check]`, `${at} ${last}`]);
    pending.delete(m.id);
    if (saved) render();
    else document.querySelectorAll(buttonsOf(m.id)).forEach(b => b.removeAttribute('disabled'));
    refocus(page, to);
    return;
  }
  const chip = closest(ev, '[data-fit]');
  if (chip) {
    const picked = Number(chip.dataset['fit']);
    budget = budget === picked ? 0 : picked; // a pressed chip pressed again lets go of the time
    $<HTMLInputElement>('#fit-min').value = '';
    markChips();
    showFit();
  }
}
page.addEventListener('input', ev => {
  const input = ev.target as HTMLInputElement;
  if (input.id !== 'fit-min') return;
  budget = Math.min(2000, Number(input.value) || 0);
  markChips();
  showFit();
});
const markChips = () => document.querySelectorAll<HTMLElement>('[data-fit]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset['fit']) === budget)));

function showFit(): void {
  showDeparture();
  // with a Next departure, the time is picked up there and the whole plan for it shows down here
  const plan = $maybe('#plan'), link = $maybe('#plan-link'), el = $maybe('#fit');
  const { picks, used, estimated } = budget < 10 ? { picks: [], used: 0, estimated: 0 } : fit(budget, riding, planning);
  if (plan) plan.hidden = budget < 10;
  if (link) link.innerHTML = picks.length ? `<a href="#plan">See a plan for all of ${minutes(budget)} ↓</a>` : '';
  if (!el || budget < 10) { if (el) el.innerHTML = ''; return; }
  if (!picks.length) { el.innerHTML = `<p class="hint">Nothing fits in ${minutes(budget)}. Even one episode runs longer.</p>`; return; }
  // a length AniList doesn't have is a guess: the pick and what the plan fills say "about"
  const about = estimated ? 'about ' : '';
  el.innerHTML = `
    <ol class="fit-list">${picks.map(p => `
      <li class="${nsfw(p.media)}" style="--c:${tint(p.media, 'var(--platform)')}">
        <img src="${cover(p.media)}" alt="" loading="lazy">
        <div><a href="anime.html?id=${p.media.id}"><b>${esc(title(p.media))}</b></a>
          <small>${p.media.format === 'MOVIE' ? 'The movie' : p.eps === 1 ? `Episode ${p.from}` : `Episodes ${p.from} to ${p.to}`}${p.finishes ? ', and that finishes it' : p.fresh ? ', a new start' : ''}</small></div>
        <span>${p.estimated ? '<small class="q">about</small> ' : ''}${minutes(p.minutes)}</span>
      </li>`).join('')}</ol>
    <p class="hint">Fills ${about}${minutes(used)} of ${minutes(budget)}${estimated ? `, ${estimated} ${plural(estimated, 'length')} estimated` : ''}.${budget - used >= 10 ? ` ${estimated ? 'About ' : ''}${minutes(budget - used)} left over for snacks.` : ''}</p>`;
}

function welcome(): void {
  textOnly(); // asks you to connect
  page.innerHTML = `
    <section class="home-hero">
      <h1>All aboard</h1>
      <p class="home-sum">Connect AniList and this page becomes your platform: what you're watching, how many episodes are left, and when the next one arrives.</p>
      <p style="display:flex;gap:10px;flex-wrap:wrap"><a class="btn" href="pass.html">Connect AniList</a><a class="btn ghost" href="search.html">Find a series</a></p>
    </section>`;
}

setInterval(() => {
  document.querySelectorAll<HTMLElement>('[data-at]').forEach(el => (el.textContent = countdown(Number(el.dataset['at']) - Date.now() / 1000)));
  if (!document.hidden) live.tick();
}, 1000);
// a change can open or go without being settled here: made in another tab, or forgotten after its 7 days
watchPending(() => {
  const now = openChanges(), same = now.size === open.size && [...now].every(([id, c]) => open.get(id)?.id === c.id);
  if (!same && riding.some(e => now.has(e.media.id) !== open.has(e.media.id) || now.get(e.media.id)?.id !== open.get(e.media.id)?.id)) refreshCards();
});
// data-ready tells the Mac app's self-test whether the page really loaded
boot().then(() => (document.documentElement.dataset['ready'] = 'ok'))
  .catch((e: unknown) => { fail(page, e); document.documentElement.dataset['ready'] = 'error'; });
