import type { Rider } from '../../backend/integrations/anilist/types.js';
import { title } from '../../backend/integrations/anilist/media.js';
import { prefs } from '../shell/prefs.js';
import { inApp } from '../../platform/host.js';
import { header } from '../shell/header.js';
import { $, $maybe, qs, closest } from '../shell/dom.js';
import { esc, safeUrl } from '../shell/escape.js';
import { FORMAT, statusLabel, minutes, countdown } from '../shell/labels.js';
import { nsfw, cover, tint } from '../shell/cards.js';
import { toast, fail, listNote } from '../shell/messages.js';
import { findSeries, getLine, buildItinerary, ROLE, type Itinerary, type Junction, type Level, type LineStop, type Order, type Stop } from '../../backend/watch-order/index.js';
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
// says is the default: release order, on the Rapid.
const SERVICES: readonly Level[] = ['express', 'rapid', 'local'];
const isLevel = (s: string | null | undefined): s is Level => SERVICES.includes(s as Level);
const asked = qs().get('stops');
const view: { order: Order; service: Level; perDay: number } = { order: qs().get('order') === 'story' ? 'story' : 'release', service: isLevel(asked) ? asked : asked === 'all' ? 'local' : 'rapid', perDay: 3 };
// The address says what is drawn, so a reload or Copy link gets the same line: an order or service the link asked for
// (in `from`) is written as the one on screen, which for a value the page doesn't know is the default; one it didn't ask
// for stays out until a button is pressed. Read when the address is written, never from a copy taken before a wait.
function withView(p: URLSearchParams, from: URLSearchParams = p): URLSearchParams {
  if (from.has('order')) p.set('order', view.order);
  if (from.has('stops')) p.set('stops', view.service);
  return p;
}
if (String(withView(qs())) !== String(qs())) history.replaceState(null, '', `?${withView(qs())}`);
let data: LineData | undefined;
let shown: Itinerary | undefined; // what render() last drew, for the share card

// ---- render --------------------------------------------------------------
function render(): void {
  if (!data) return; // still loading
  const d = data, { anchor, list, user } = d;
  // everything the page, the share card and Add all say about the line comes from this one itinerary
  const it = buildItinerary({ stops: d.stops, transfers: d.transfers, capped: d.capped, order: view.order, service: view.service, list, uncertain: d.uncertain, perDay: view.perDay, now: Date.now() });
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

  $('#stops').innerHTML = it.stops.map(({ stop: m, entry: e, episodes: eps, length, ridden: done, here, slot, junctions }, i) => {
    const air = m.status === 'RELEASING' && m.nextAiringEpisode
      ? `<span class="tag live">Ep ${m.nextAiringEpisode.episode} in ${countdown(m.nextAiringEpisode.timeUntilAiring ?? 0)}</span>` : '';
    const soon = m.status === 'NOT_YET_RELEASED' ? `<span class="tag soon">Under construction${m.startDate?.year ? `, opens ${m.startDate.year}` : ''}</span>` : '';
    const meta = [FORMAT[m.format ?? ''], m.season ? `${m.season.charAt(0) + m.season.slice(1).toLowerCase()} ${m.seasonYear}` : m.startDate?.year,
      eps && m.format !== 'MOVIE' ? `${eps} × ${length}m` : m.format === 'MOVIE' && m.duration ? `${m.duration} min` : ''].filter(Boolean);
    return `
      <li class="stop role-${m.role}${done ? ' done' : ''}${here ? ' here' : ''}" style="--c:${tint(m, 'var(--line)')}">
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
            ${air}${soon}
            ${m.averageScore ? `<span class="tag">${m.averageScore}%</span>` : ''}
            ${e ? `<span class="tag s-${e.status}">${statusLabel(e.status)}${e.status === 'CURRENT' ? ` ${e.progress}/${eps || '?'}` : ''}</span>`
              : planSlot(m.id, undefined, user?.canWrite, slot !== 'uncertain')}
          </div>
        </div>
      </li>${junctions.map(branch).join('')}`;
  }).join('') || `<li class="empty">No stops on this service.${view.service === 'local' ? '' : ' Switch to Local to see every stop.'}</li>`;

  $('#summary').innerHTML = `
    <div class="stat"><b>${it.stops.length}</b><span>stops</span></div>
    <div class="stat"><b>${it.episodes}</b><span>episodes</span></div>
    <div class="stat"><b>${minutes(it.minutes)}</b><span>ride time</span></div>`;
  const { first, last } = it.years ?? {};
  $('#years').textContent = `Watch order${it.years ? `, ${first}${last && last !== first ? ` to ${last}` : ''}` : ''}`;

  const { days, at } = it.arrival;
  const arrive = new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  $('#arrive').innerHTML = it.left.episodes
    ? `${it.history ? `${it.left.episodes} episodes left. ` : ''}At ${view.perDay} a day you arrive on <b>${arrive}</b>, ${days} day${days === 1 ? '' : 's'} from now.`
    : it.history ? 'You have ridden the whole line. Nice.' : '';
  $('#perday-val').textContent = String(view.perDay);

  $('#progress').hidden = !it.history && !d.listError;
  if (d.listError) $('#progress').innerHTML = listNote(d.listError);
  else if (it.history) {
    const pct = it.progress ?? 0; // a line without minutes yet shows 0% here (the share card leaves progress out)
    $('#progress').innerHTML = `
      <div class="bar"><i style="width:${pct}%"></i></div>
      <p>${esc(user?.name)}: ${pct}% of the line ridden (${minutes(it.ridden.minutes)}).</p>`;
  }
  const missing = it.planning; // an uncertain show is checked, not added again
  $('#plan-all').hidden = !user?.canWrite || !missing.length;
  $('#plan-all').textContent = `Add ${missing.length} unwatched to Planning`;
  $('#plan-all').onclick = () => void plan(missing);

  const { alternate: alts, spinOff: spins } = it.transfers;
  $('#transfers').hidden = !d.transfers.length;
  $('#transfer-list').innerHTML = `${[alts && `${alts} other version${alts === 1 ? '' : 's'}`, spins && `${spins} spin-off${spins === 1 ? '' : 's'}`].filter(Boolean).join(' and ')} branch off this line. Look for the junctions along the track; each branch is its own line.`;

  document.querySelectorAll<HTMLElement>('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset['value'] === (b.dataset['view'] === 'order' ? view.order : view.service))));
  const hidden = it.omitted.length;
  $('#svc-note').innerHTML = ({ express: 'Express: only the main story, the TV seasons and movies that continue it.', rapid: 'Rapid: the main story plus the extras most fans watch.', local: 'Local: every stop. Extras most people skip are labelled.' } satisfies Record<Level, string>)[view.service]
    + (hidden ? ` <b>${hidden} stop${hidden === 1 ? '' : 's'} skipped.</b>` : '');
  $('#capped').hidden = !it.capped;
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
    facts: [`${it.stops.length} stops`, `${it.episodes} episodes`, `${minutes(it.minutes)} ride time`, it.order === 'story' ? 'story order' : 'release order'],
    progress: it.progress, rider: user?.name,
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
  const b = closest(e, '[data-view]');
  if (b) {
    const v = b.dataset['value'];
    if (b.dataset['view'] === 'order') view.order = v === 'story' ? 'story' : 'release'; else if (isLevel(v)) view.service = v;
    const p = qs();
    p.set('order', view.order); p.set('stops', view.service);
    history.replaceState(null, '', `?${p}`);
    render();
  }
  const add = closest(e, '[data-plan]');
  if (add) void plan([Number(add.dataset['plan'])]);
  if (closest(e, '[data-recheck]')) void check();
  if (closest(e, '#card')) shareCard();
  if (closest(e, '#share') && data) {
    // an animetro:// link only opens in the app, so the app shares the AniList page instead
    const link = inApp ? `https://anilist.co/anime/${data.anchor.id}` : location.href;
    void navigator.clipboard.writeText(link).then(() => toast('Link copied. Send it to a friend who keeps asking.'), () => toast(link));
  }
});
$('#perday').addEventListener('input', e => { view.perDay = Number((e.target as HTMLInputElement).value); render(); });

boot().catch((err: unknown) => { $maybe('#loading')?.remove(); $('#map').hidden = false; fail($('#stops'), err); });
