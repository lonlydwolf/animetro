import type { Rider } from '../../backend/integrations/anilist/types.js';
import { title } from '../../backend/integrations/anilist/media.js';
import { prefs } from '../shell/prefs.js';
import { inApp } from '../../platform/host.js';
import { header } from '../shell/header.js';
import { art } from '../brand/kodama.js';
import { $, $maybe, qs, closest } from '../shell/dom.js';
import { esc, safeUrl } from '../shell/escape.js';
import { FORMAT, statusLabel, minutes, countdown } from '../shell/labels.js';
import { nsfw, cover, tint } from '../shell/cards.js';
import { toast, fail, listNote } from '../shell/messages.js';
import { findSeries, getLine, buildItinerary, readAdded, writeAdded, ROLE, type Itinerary, type Junction, type Level, type LineStop, type Order, type Stop } from '../../backend/watch-order/index.js';
import { lineCard, showCard } from '../sharing/share.js';
import { addToPlanning, changes, checkList, openChanges, riderList, setsEntry, type Entry, type SavedEntry, type Settled } from '../../backend/library/index.js';
import { planReport, planSlot, afterPlan, afterCheck, alsoFound, inDoubt } from '../library/plan.js';
import { toldHere } from '../library/notice.js';

interface LineData {
  stops: LineStop[];
  transfers: Stop[];
  anchor: Stop;
  list: Map<number, Entry | SavedEntry>; // your list, plus anything just planned here
  uncertain: Set<number>; // shows a + Planning here may or may not have added (AniList never confirmed it)
  user: Rider | null;
  listError: unknown;
  capped: boolean;
}

header();

// order: release | story; stops: express | rapid | local (old links said "all", which is local). Anything else a link
// says is the default: release order, on the Rapid. add: skipped stops the rider added back to this route, by show id.
const SERVICES: readonly Level[] = ['express', 'rapid', 'local'];
const isLevel = (s: string | null | undefined): s is Level => SERVICES.includes(s as Level);
const NAME = { express: 'Express', rapid: 'Rapid', local: 'Local' } satisfies Record<Level, string>;
const s = (n: number): string => (n === 1 ? '' : 's'); // a plural's ending
const NOTE = { express: 'Express: only the main story, the TV seasons and movies that continue it.', rapid: 'Rapid: the main story plus the extras most fans watch.', local: 'Local: every stop. Extras most people skip are labelled.' } satisfies Record<Level, string>;
const asked = qs().get('stops');
// `added` and `open` are this page's only: no setting or list entry changes when the rider adds a stop back or looks at why
const view: { order: Order; service: Level; perDay: number; added: Set<number>; open: boolean } = {
  order: qs().get('order') === 'story' ? 'story' : 'release', service: isLevel(asked) ? asked : asked === 'all' ? 'local' : 'rapid', perDay: 3,
  added: new Set(readAdded(qs().get('add'))), open: false,
};
// The address says what is drawn, so a reload or Copy link gets the same line: an order or service the link asked for
// (in `from`) is written as the one on screen, which for a value the page doesn't know is the default; one it didn't ask
// for stays out until a button is pressed. The stops added back are written while there are any, and only those that
// count once the line is drawn (render()). Read when the address is written, never from a copy taken before a wait.
function withView(p: URLSearchParams, from: URLSearchParams = p): URLSearchParams {
  if (from.has('order')) p.set('order', view.order);
  if (from.has('stops')) p.set('stops', view.service);
  if (view.added.size) p.set('add', writeAdded(view.added)); else p.delete('add');
  return p;
}
const keepAddress = (): void => { if (String(withView(qs())) !== String(qs())) history.replaceState(null, '', `?${withView(qs())}`); };
keepAddress();
let data: LineData | undefined;
let shown: Itinerary | undefined; // what render() last drew, for the share card

// ---- render --------------------------------------------------------------
function render(): void {
  if (!data) return; // still loading
  const d = data, { anchor, list, user } = d;
  // everything the page, the share card and Add all say about the line comes from this one itinerary
  const it = buildItinerary({ stops: d.stops, transfers: d.transfers, capped: d.capped, order: view.order, service: view.service, list, uncertain: d.uncertain, perDay: view.perDay, now: Date.now(), added: view.added });
  shown = it;
  const letter = (title(anchor).match(/[A-Za-z]/)?.[0] || 'A').toUpperCase();

  const branch = ({ media: t, kind, earlier }: Junction) => {
    const e = list.get(t.id), year = t.startDate?.year;
    const label = kind === 'alt' ? `Transfer to the ${earlier ? 'earlier' : 'other'} version${year ? ` (${year})` : ''}` : 'Branch line: spin-off';
    return `
      <li class="junction ${kind}" style="--b:${tint(t, 'var(--dim)')}">
        <span class="switch" aria-hidden="true"></span>
        <a class="branch${nsfw(t)}" href="line.html?id=${t.id}">
          <img src="${cover(t)}" alt="" loading="lazy">
          <span class="branch-text"><small class="branch-kind">${label}</small><b>${esc(title(t))}</b>
            <small>${[FORMAT[t.format ?? ''], year, kind === 'alt' ? 'its own continuity' : 'a side line'].filter(Boolean).join(' · ')}</small></span>
          ${e ? `<span class="tag s-${e.status}">${statusLabel(e.status)}</span>` : ''}
        </a>
      </li>`;
  };

  $('#stops').innerHTML = it.stops.map(({ stop: m, entry: e, episodes: eps, aired, length, guessed, ridden: done, here, slot, junctions, added }, i) => {
    const air = m.status === 'RELEASING' && m.nextAiringEpisode
      ? `<span class="tag live">${aired === null ? '' : `${aired} of ${eps} out · `}Ep ${m.nextAiringEpisode.episode} in ${countdown(m.nextAiringEpisode.timeUntilAiring ?? 0)}</span>` : '';
    const soon = m.status === 'NOT_YET_RELEASED' ? `<span class="tag soon">Under construction${m.startDate?.year ? `, opens ${m.startDate.year}` : ''}</span>` : '';
    // what the totals count it as: AniList's numbers, or what they guess (the same 24 or 100 minutes they add up)
    const counts = guessed === 'episodes' ? ['episode count unknown']
      : guessed === 'length' ? [m.format !== 'MOVIE' && `${eps} episode${s(eps)}`, `length unknown, assumed ${length} min`]
      : [eps && m.format !== 'MOVIE' ? `${eps} × ${length}m` : m.format === 'MOVIE' && m.duration ? `${m.duration} min` : ''];
    const meta = [FORMAT[m.format ?? ''], m.season ? `${m.season.charAt(0) + m.season.slice(1).toLowerCase()} ${m.seasonYear}` : m.startDate?.year, ...counts].filter(Boolean);
    return `
      <li class="stop role-${m.role}${done ? ' done' : ''}${here ? ' here' : ''}${added ? ' added' : ''}" style="--c:${tint(m, 'var(--line)')}">
        <span class="code" aria-hidden="true"><small>${letter}</small>${String(i + 1).padStart(2, '0')}</span>
        <span class="node" aria-hidden="true"></span>
        ${here ? '<span class="you">You are here</span>' : ''}
        <div class="stop-body">
          <a href="anime.html?id=${m.id}" class="stop-link${nsfw(m)}">
            <img src="${cover(m)}" alt="" loading="lazy">
            <span>
              <b>${esc(title(m))}</b>
              ${m.title?.english && m.title.english !== m.title.romaji ? `<small class="romaji">${esc(m.title.romaji)}</small>` : ''}
              <span class="meta">${meta.map(esc).join('<i></i>')}</span>
            </span>
          </a>
          <div class="tags">
            ${m.role !== 'main' || m.svc.level === 'local' ? `<span class="tag role${m.svc.level === 'local' ? ' skip' : ''}" title="${m.svc.level === 'local' ? 'Most people skip this stop' : 'An extra most fans watch'}">${
              m.role === 'recap' ? ROLE.recap : m.role === 'main' ? esc((m.svc.why ?? '').charAt(0).toUpperCase() + (m.svc.why ?? '').slice(1)) : `${m.role ? ROLE[m.role] : undefined} · ${esc(m.svc.why)}`}</span>` : ''}
            ${added ? `<span class="tag added">Added back</span><button type="button" class="tag drop" data-exclude="${m.id}" aria-label="Remove ${esc(title(m))} from this route">Remove</button>` : ''}
            ${air}${soon}
            ${m.averageScore ? `<span class="tag">${m.averageScore}%</span>` : ''}
            ${e ? `<span class="tag s-${e.status}">${statusLabel(e.status)}${e.status === 'CURRENT' ? ` ${e.progress}/${eps || '?'}` : ''}</span>`
              : planSlot(m.id, undefined, user?.canWrite, slot !== 'uncertain')}
          </div>
        </div>
      </li>${junctions.map(branch).join('')}`;
  }).join('') || `<li class="empty">No stops on this service.${view.service === 'local' ? '' : ' Switch to Local to see every stop.'}</li>`;

  const { coming } = it.count, total = totals(it), notes = guesses(it);
  const q = (t: string) => (t ? `<small class="q">${t}</small> ` : '');
  $('#summary').innerHTML = `
    <div class="stat"><b>${total.stops.n}</b><span>${total.stops.unit}${coming ? ` <small class="coming" title="Not out yet, so not counted">+${coming} coming</small>` : ''}</span></div>
    <div class="stat"><b>${q(total.episodes.q)}${total.episodes.n}</b><span>${total.episodes.unit}</span></div>
    <div class="stat"><b>${q(total.ride.q)}${total.ride.n}</b><span>${total.ride.unit}</span></div>
    ${notes ? `<p class="summary-note">${esc(notes)}</p>` : ''}`;
  const { first, last } = it.years ?? {};
  $('#years').textContent = `Watch order${it.years ? `, ${first}${last && last !== first ? ` to ${last}` : ''}` : ''}`;

  // the whole line, ridden to its end
  $('#done').hidden = !it.complete;
  if (!$('#done').hidden) $('#done').innerHTML = `${art('complete')}
    <div><h2 id="done-h">Journey complete</h2>
      <p>You have ridden the whole line. ${it.count.stops === 1 ? '1 stop' : `All ${total.stops.n} stops`}, ${q(total.ride.q)}${total.ride.n}.</p>
      <button class="btn" type="button" data-card>Share card</button></div>`;

  $('#arrive').innerHTML = arrival(it);
  $('#perday-val').textContent = String(view.perDay);

  $('#progress').hidden = !it.history && !d.listError;
  if (d.listError) $('#progress').innerHTML = listNote(d.listError);
  else if (it.history) {
    // a share only of a whole line with minutes: a partial line says what was ridden of how much at least
    const ridden = `${it.ridden.estimated ? 'about ' : ''}${minutes(it.ridden.minutes)}`;
    $('#progress').innerHTML = it.progress !== null ? `
      <div class="bar"><i style="width:${it.progress}%"></i></div>
      <p>${esc(user?.name)}: ${it.estimated ? 'about ' : ''}${it.progress}% of the line ridden (${ridden}).</p>`
      : `<p>${esc(user?.name)}: ${!it.minutes ? 'no ride time yet' : it.ridden.minutes ? `${ridden} ridden of at least ${minutes(it.minutes)}` : 'nothing ridden yet'}.</p>`;
  }
  const missing = it.planning; // an uncertain show is checked, not added again
  $('#plan-all').hidden = !user?.canWrite || !missing.length;
  $('#plan-all').textContent = `Add ${missing.length} unwatched to Planning`;
  $('#plan-all').onclick = () => void plan(missing);

  const { alternate: alts, spinOff: spins } = it.transfers;
  $('#transfers').hidden = !d.transfers.length;
  $('#transfer-list').innerHTML = `${[alts && `${alts} other version${alts === 1 ? '' : 's'}`, spins && `${spins} spin-off${spins === 1 ? '' : 's'}`].filter(Boolean).join(' and ')} branch off this line. Look for the junctions along the track; each branch is its own line.`;

  document.querySelectorAll<HTMLElement>('button[data-view="order"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset['value'] === view.order)));
  document.querySelectorAll<HTMLInputElement>('input[data-view="stops"]').forEach(b => { b.checked = b.dataset['value'] === view.service; });
  $('#svc-note').textContent = NOTE[view.service];
  skips(it);
  $('#capped').hidden = !it.capped;
  // a stop the link added that this view rides anyway, or that isn't on the line, goes: the address says what is drawn
  if (it.added.length !== view.added.size) { view.added = new Set(it.added); keepAddress(); }
}

// The stops this service skips: their count opens a list of them, each with why, that adds one back to this route
// while the service stays as chosen. Opening it and adding or removing a stop only redraw: nothing is asked or saved.
function skips(it: Itinerary): void {
  const left = it.omitted.length, back = it.added.length;
  $('#skips').hidden = !it.skipped.length;
  $('#skips-count').textContent = left ? `${left} stop${s(left)} skipped${back ? `, ${back} added back` : ''}` : `${back} skipped stop${s(back)} added back`;
  $('#skips-toggle').setAttribute('aria-expanded', String(view.open));
  $('#skip-panel').hidden = !view.open;
  $('#skip-intro').textContent = `Add any of them to this route and stay on the ${NAME[view.service]}. Your list and settings don't change.`;
  $('#skip-list').innerHTML = it.skipped.map(({ stop: m, reason, added }) => {
    const meta = [FORMAT[m.format ?? ''], m.startDate?.year].filter(Boolean).join(' · '), name = esc(title(m));
    return `
      <li class="skip-item${added ? ' added' : ''}">
        <span class="skip-text"><b>${name}</b>${meta ? `<small>${esc(meta)}</small>` : ''}<span class="skip-why">${esc(reason)}</span></span>
        <span class="skip-act">${added
          ? `<span class="tag added">Added</span><button type="button" class="tag drop" data-exclude="${m.id}" aria-label="Remove ${name} from this route">Remove</button>`
          : `<button type="button" class="tag add" data-include="${m.id}" aria-label="Add ${name} to this route">+ Add</button>`}</span>
      </li>`;
  }).join('');
  $('#skips-reset').hidden = !back;
  $('#skips-reset').textContent = `Back to plain ${NAME[view.service]}`;
}

// Adds a skipped stop back to this route, or takes one off again, and says what the route comes to now. The keyboard
// stays where it was: on the same stop's button in the list, or, when the button on the line went with its stop, on the
// stop that took its place.
function addBack(id: number, on: boolean, from: HTMLElement): void {
  const skipped = shown?.skipped.find(s => s.stop.id === id);
  if (!skipped) return;
  const row = from.closest('#stops > li.stop'), at = row ? [...document.querySelectorAll('#stops > li.stop')].indexOf(row) : -1;
  if (on) view.added.add(id); else view.added.delete(id);
  render();
  keepAddress();
  if (at >= 0) {
    const links = document.querySelectorAll<HTMLElement>('#stops > li.stop .stop-link');
    (links[Math.min(at, links.length - 1)] ?? $('#skips-toggle')).focus();
  } else ($maybe(`#skip-list [data-include="${id}"], #skip-list [data-exclude="${id}"]`) ?? $('#skips-toggle')).focus();
  said(`${title(skipped.stop)} ${on ? 'added to' : 'taken off'} this route.`);
}
// Back to the plain service: every stop added back goes.
function plainService(): void {
  view.added.clear();
  render();
  keepAddress();
  $('#skips-toggle').focus();
  said(`Back to plain ${NAME[view.service]}.`);
}
// What a screen reader hears after a change: what changed, and the totals it comes to.
function said(what: string): void {
  const it = shown;
  if (!it) return;
  $('#skips-said').textContent = `${what} ${facts(it).join(', ')}.`;
}

// The line's totals in words, qualified by what the itinerary says of them: a capped line has more stops than these
// ("120+"), a partial one at least these episodes and minutes, and one with lengths guessed about this much ride time.
// The page, what a screen reader hears and the share card all say them this way.
function totals(it: Itinerary): Record<'stops' | 'episodes' | 'ride', { q: string; n: string; unit: string }> {
  const floor = it.partial ? 'at least' : '';
  return {
    stops: { q: '', n: `${it.count.stops}${it.capped ? '+' : ''}`, unit: `stop${it.capped ? 's' : s(it.count.stops)}` },
    episodes: { q: floor, n: String(it.episodes), unit: `episode${s(it.episodes)}` },
    ride: { q: floor || (it.estimated ? 'about' : ''), n: minutes(it.minutes), unit: 'ride time' },
  };
}
const facts = (it: Itinerary): string[] => Object.values(totals(it)).map(t => [t.q, t.n, t.unit].filter(Boolean).join(' '));
// What the totals rest on guesses about, in a line under them: lengths assumed, and stops counted as 0 for want of a count
function guesses(it: Itinerary): string {
  const { estimated: e, unknown: u } = it;
  return [e && (e === 1 ? '1 stop\'s length is estimated' : `${e} stops' lengths are estimated`),
    u && (u === 1 ? '1 stop has no episode count' : `${u} stops have no episode count`)].filter(Boolean).join(' · ');
}

const MORE = 'More of this line is still to come.';
// When the rider gets to the end of the line at their pace, or, while a stop is still airing, when they are caught up
// with what is out, and how much is still to come: one episode a week is what the page assumes, not a schedule. How many
// more a stop has isn't always known (airsOn): then the line only says that more is coming, or at least how many.
// A partial line (capped, or a stop without an episode count) has more to ride than it counts: at least that many
// episodes left, and the day is the earliest it could be.
function arrival(it: Itinerary): string {
  const { left, toAir, airsOn, history, partial } = it, { days, at } = it.arrival;
  // nothing out yet is nothing ridden: no arrival to give
  if (!left.episodes) return !history || !it.minutes ? '' : partial ? 'You have ridden every episode counted so far.'
    // everything counted is seen, but a stop airs on, or isn't out yet
    : it.complete ? 'You have ridden the whole line. Nice.' : `You're caught up. ${MORE}`;
  const date = `<b>${new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</b>, ${days} day${s(days)} from now.`;
  const on = partial ? 'no earlier than' : 'on';
  const lead = history ? `${partial ? 'At least ' : ''}${left.episodes} episode${s(left.episodes)} left. ` : '';
  if (!toAir.episodes && !airsOn) return `${lead}At ${view.perDay} a day you arrive ${on} ${date}`;
  const least = airsOn ? 'At least ' : '';
  const still = !toAir.episodes ? MORE : toAir.episodes === 1 ? `${least}1 episode is still to air.`
    : `${least}${toAir.episodes} episodes are still to air${toAir.stops > 1 ? ` on ${toAir.stops} stops, one a week on each.` : ', one a week.'}`;
  if (!left.out) return history ? `You're caught up${partial ? ' on every episode counted' : ''}. ${still}` : still;
  return `${lead}At ${view.perDay} a day you'll be caught up ${on} ${date} ${still}`;
}

// The line is drawn from your list as it was when the page loaded, so what it offers to add is only a hint:
// addToPlanning() checks those shows again (fresh, as the signed-in account) and adds only the ones still not
// on your list, in one attempt. The line is then redrawn from what that check found. A show AniList never confirmed
// (its answer was lost) offers Check list instead of + Planning: checkList() reads the list again, as the same
// account, and sends nothing. One save or check at a time.
let planning = false;
let odd = new Set<number>(); // which check saw these last isn't known, so only this page's next one can tell
let late: Settled[] = []; // found out about meanwhile by another read: used if this page's own didn't find out
const lock = () => document.querySelectorAll<HTMLButtonElement>('[data-plan], [data-recheck], #plan-all').forEach(b => (b.disabled = true));
async function plan(ids: number[]): Promise<void> {
  const d = data;
  if (planning || !ids.length || !d) return;
  planning = true;
  lock();
  const r = await addToPlanning(ids);
  afterPlan(d, r);
  for (const id of r.held) odd.add(id);
  late = late.filter(s => !odd.has(s.change.media));
  planning = false;
  const more = catchUp(d);
  render();
  $<HTMLButtonElement>('#plan-all').disabled = false;
  toast([planReport(r, ids.length), ...more].join(' '));
}
// Check list: every uncertain show on the line in one read, whichever one was clicked
async function check(): Promise<void> {
  const d = data;
  if (planning || !d || !d.uncertain.size) return;
  planning = true;
  lock();
  const ids = [...d.uncertain];
  const r = await checkList(ids);
  // another tab changed or checked these meanwhile, and didn't find the same (as far as this page heard)
  odd = new Set(r.list ? ids.filter(id => inDoubt(r, id, late.findLast(s => s.change.media === id))) : []);
  late = late.filter(s => !odd.has(s.change.media));
  const plain = ids.filter(id => !odd.has(id));
  const said = [plain.length && afterCheck(d, plain, r), odd.size && `Another tab changed or checked ${odd.size === 1 ? nameOf(d, [...odd][0]!) : `${odd.size} shows`} during that check, so it can't say for ${odd.size === 1 ? 'it' : 'them'}. Check list again to see.`].filter(Boolean).join(' ');
  planning = false;
  const more = catchUp(d);
  render();
  $<HTMLButtonElement>('#plan-all').disabled = false;
  // a check that got no answer has nothing to add to what the other read found out
  toast(more.length && !d.uncertain.size ? more.join(' ') : [said, ...more].join(' '));
}
const nameOf = (d: LineData, id: number): string => title([...d.stops, ...d.transfers].find(x => x.id === id));
// What a fresh read somewhere else found out about a show that is still uncertain here, and the sentence that says so.
function hear(d: LineData, { change: { media: id }, now }: Settled): string {
  return `${nameOf(d, id)}: ${afterCheck(d, [id], { list: new Map(now ? [[id, { mediaId: id, updatedAt: null, status: now.status ?? null, progress: now.progress ?? 0 }]] : []), accountChanged: false })}`;
}
const catchUp = (d: LineData): string[] => { const l = late; late = []; return l.filter(s => d.uncertain.has(s.change.media)).map(s => hear(d, s)); };

// A fresh read found out about one of them somewhere else: the one automatic check, here or in another tab. While a
// save or check of this page's own is on its way, it waits for that (catchUp()).
changes.on({ settled: s => {
  const d = data, c = s.change;
  if (!d || c.rider !== d.user?.id || !setsEntry(c) || !d.uncertain.has(c.media)) return; // a score isn't shown here: the notice says it
  toldHere(s);
  if (planning) { late.push(s); return; }
  if (odd.has(c.media)) { toast(`${nameOf(d, c.media)}: ${alsoFound(s)}`); return; }
  const said = hear(d, s);
  render();
  toast(said);
} });

function shareCard(): void {
  if (!data || !shown) return;
  const { anchor, user } = data;
  const it = shown;
  void showCard(() => lineCard({
    name: title(anchor),
    color: tint(anchor, '#ffd23f'), // the share card is an image, so it keeps the cover's own color
    banner: safeUrl(anchor.bannerImage) ? anchor.bannerImage : anchor.coverImage?.large,
    stops: it.stops.map(s => ({ name: title(s.stop), state: s.card })),
    facts: facts(it).map((f, i) => (i === 0 && it.count.coming ? `${f} (+${it.count.coming} coming)` : f)).concat(it.order === 'story' ? 'story order' : 'release order'),
    progress: it.progress, approx: it.estimated > 0, rider: user?.name,
  }), `${title(anchor).replace(/[^\w]+/g, '-').toLowerCase()}-watch-order.png`);
}

// ---- boot ----------------------------------------------------------------
async function boot(): Promise<void> {
  let id: number | undefined = Number(qs().get('id'));
  const q = qs().get('q');
  if (!id && q) {
    id = await findSeries(q, { adult: prefs.adult });
    if (!id) throw new Error(`No series called "${qs().get('q')}" found. Try the English or Japanese title.`);
    // the search is done with: the address names the series it found, and keeps the view on screen
    history.replaceState(null, '', `line.html?${withView(new URLSearchParams({ id: String(id) }), qs())}`);
  }
  if (!id) { location.href = 'search.html'; return; }
  const { stops, transfers, anchor, capped } = await getLine(id, { adult: prefs.adult, found: n => ($('#found').textContent = `${n} stop${n === 1 ? '' : 's'} found`) });
  // who you are or your list couldn't be read (error): the line still shows, without your progress or save buttons
  const { user, list, error: listError } = await riderList([...stops, ...transfers].map(m => m.id));
  // a + Planning AniList never confirmed, from before this page was opened, is still uncertain unless your list has the show
  const open = user?.canWrite ? openChanges() : new Map<number, never>();
  const uncertain = new Set([...stops, ...transfers].map(m => m.id).filter(m => open.get(m)?.before === null && !list.has(m)));
  data = { stops, transfers, anchor, list, uncertain, user, listError, capped };

  if (tint(anchor, '')) document.documentElement.style.setProperty('--cover', tint(anchor, ''));
  document.title = `${title(anchor)} watch order · Animetro`;
  $('#name').textContent = title(anchor);
  $('#hero').style.setProperty('--banner', safeUrl(anchor.bannerImage) ? `url("${anchor.bannerImage}")` : 'none');
  $('#loading').remove();
  $('#map').hidden = false;
  render();
}

document.addEventListener('click', e => {
  // order is two buttons; the stops are tier chips, radio buttons, which a click or an arrow key clicks
  const b = closest(e, '[data-view]');
  if (b) {
    const v = b.dataset['value'];
    if (b.dataset['view'] === 'order') view.order = v === 'story' ? 'story' : 'release'; else if (isLevel(v)) view.service = v;
    // a stop added back stays through a change of order, and of service while the new one still skips it (render())
    render();
    const p = qs();
    p.set('order', view.order); p.set('stops', view.service);
    history.replaceState(null, '', `?${withView(p)}`);
  }
  const include = closest(e, '[data-include]'), exclude = closest(e, '[data-exclude]');
  if (include) addBack(Number(include.dataset['include']), true, include);
  if (exclude) addBack(Number(exclude.dataset['exclude']), false, exclude);
  if (closest(e, '#skips-toggle')) {
    view.open = !view.open;
    $('#skips-toggle').setAttribute('aria-expanded', String(view.open));
    $('#skip-panel').hidden = !view.open;
  }
  if (closest(e, '#skips-reset')) plainService();
  const add = closest(e, '[data-plan]');
  if (add) void plan([Number(add.dataset['plan'])]);
  if (closest(e, '[data-recheck]')) void check();
  if (closest(e, '#card, [data-card]')) shareCard();
  if (closest(e, '#share') && data) {
    // an animetro:// link only opens in the app, so the app shares the AniList page instead
    const link = inApp ? `https://anilist.co/anime/${data.anchor.id}` : location.href;
    void navigator.clipboard.writeText(link).then(() => toast('Link copied. Send it to a friend who keeps asking.'), () => toast(link));
  }
});
$('#perday').addEventListener('input', e => { view.perDay = Number((e.target as HTMLInputElement).value); render(); });

// no line, no map: the error stands alone, away from the track and the buttons (the map may be up if drawing it is what failed)
boot().catch((err: unknown) => { $maybe('#loading')?.remove(); $('#map').hidden = true; fail($('#failed'), err); });
