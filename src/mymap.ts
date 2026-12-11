import type { Media, MediaListCollection, Rider, ScoreFormat, User } from './anilist.js';
import { gql, me, title, prefs, CARD } from './api.js';
import { header, $, $maybe, closest, esc, message, fail, qs, safeUrl, STATUS, card, type CardMedia } from './ui.js';
import { franchises, districts, ride, rewind, firstYear, clean, overlay, apart, compatibility, rideTogether, STEP, MIN_SHARED, MIN_SCORED, type District, type Line, type Station, type Compatibility, type RiderEntry, type SharedLine } from './backend/map/index.js';
import { lineSvg, marker, riderMarker, STATE, PALETTE, type LineLook } from './frontend/map/draw.js';
import type { Level } from './backend/watch-order/index.js';

header();
const page = $('#page');
let lines: Line[] = [], mine: RiderEntry[] = [], filter = 'all';
// train service, the same toggle as the line page, kept in the address so a reload or shared link keeps it
const SERVICES: Readonly<Record<Level, string>> = { express: 'Express', rapid: 'Rapid', local: 'Local' };
const isLevel = (s: string | null | undefined): s is Level => !!s && Object.hasOwn(SERVICES, s);
const NOTE: Readonly<Record<Level, string>> = { express: 'Express: only the main story.', rapid: 'Rapid: the main story plus the extras most fans watch.', local: 'Local: every stop, extras most people skip included.' };
const stops = qs().get('stops');
let svc: Level = isLevel(stops) ? stops : 'rapid';
// Map Rewind: null = now, else the year the map is rewound to
const NOW = new Date().getFullYear();
let year: number | null = null, playing: ReturnType<typeof setInterval> | null = null;
// Shared carriage: a friend's map over yours. The friend lives only in the address (?with=name), never in storage.
// friend: null, or a name being looked up, or why it failed (retry: whether trying again could help), or a friend
// aboard with their list, the overlaid map, the compatibility score and the shows on both Planning lists.
type Ready = { name: string; state: 'ready'; user: User; format: ScoreFormat | null | undefined; entries: RiderEntry[]; view: ReturnType<typeof overlay>; compat: Compatibility; picks: Media[] };
type Friend = { name: string; state: 'loading' } | { name: string; state: 'error'; msg: string; retry: boolean } | Ready;
let rider: Rider | null = null, myFormat: ScoreFormat | null | undefined = null, friend: Friend | null = null, seq = 0, allTheirs = false;
const aboard = (): Ready | null => (friend?.state === 'ready' ? friend : null);
const riding = () => !!aboard();
// What LIST answers. A private list comes back as a null MediaListCollection, with an error beside it.
interface ListData { User: { mediaListOptions?: { scoreFormat?: ScoreFormat | null } | null } | null; MediaListCollection: MediaListCollection<RiderEntry> | null }
const statusOf = (e: unknown) => (e as { status?: number } | null)?.status;
// The same question for you and your friend: the whole list with each show's franchise neighbours, scores on
// AniList's 100-point scale whatever format the rider uses, and that format.
const LIST = `query($u:Int){ User(id:$u){ mediaListOptions{ scoreFormat } } MediaListCollection(userId:$u,type:ANIME){ lists{ entries{ status progress score(format:POINT_100) updatedAt completedAt{year month day} startedAt{year month day} media{
    id title{english romaji} format status episodes duration popularity averageScore isAdult startDate{year month day} studios(isMain:true){ nodes{ name isAnimationStudio } }
    relations{ edges{ relationType(version:2) node{ id type format status duration popularity isAdult title{english romaji} startDate{year month day} } } } } } } } }`;

async function boot(): Promise<void> {
  const user = await me();
  if (!user) {
    page.innerHTML = `<section class="fy-hero"><h1>Your metro map</h1>
      <p class="hint" style="font-size:1rem;max-width:56ch">Every franchise you've watched, drawn as a metro line. Connect AniList (a username is enough) to draw yours.</p>
      <a class="btn" href="pass.html">Connect AniList</a></section>`;
    return;
  }
  const d = await gql<ListData>(LIST, { u: user.id });
  if (!d.MediaListCollection) throw new Error("AniList didn't send your list. Try again.");
  // 18+ titles (and 18+ neighbouring stops) stay off the map unless 18+ is on
  mine = clean(d.MediaListCollection.lists.flatMap(l => l.entries), prefs.adult());
  myFormat = d.User?.mediaListOptions?.scoreFormat;
  rider = user;
  lines = franchises(mine);
  lines.forEach((l, i) => (l.color = PALETTE[i % PALETTE.length]));
  render(user);
  addEventListener('resize', debounce(() => draw(), 200));
  const withName = qs().get('with');
  if (withName) void board(withName);
}

// ---- shared carriage: loading a friend ----------------------------------
// A name as typed, or pasted from a profile address (anilist.co/user/Name/).
const nameOf = (s: string) => (s.trim().match(/anilist\.co\/user\/([^/?#\s]+)/i)?.[1] || s.trim().replace(/^@/, ''));
// keep ?with= (and ?stops=) in the address, so a reload or a shared link rides with the same friend
function address(name: string | null): void {
  const p = qs();
  if (name) p.set('with', name); else p.delete('with');
  history.replaceState(null, '', String(p) ? `?${p}` : location.pathname);
}

async function board(typed: string): Promise<void> {
  const name = nameOf(typed), my = ++seq;
  const failed = (msg: string, keep = false) => { if (my !== seq) return; friend = { name, state: 'error', msg, retry: keep }; if (!keep) address(null); carriage(); };
  if (!/^[\w-]{1,40}$/.test(name)) return failed(`"${name}" can't be an AniList username: those are letters and numbers only.`);
  friend = { name, state: 'loading' };
  allTheirs = false;
  address(name);
  carriage();
  let user: User | null;
  try {
    user = (await gql<{ User: User | null }>(`query($n:String){ User(name:$n){ id name avatar{large} } }`, { n: name }, { remember: false })).User;
  } catch (e) {
    return statusOf(e) === 404 ? failed(`No AniList user called "${name}". Check the spelling.`) : failed(`Couldn't look up ${name}: ${message(e)}`, true);
  }
  if (my !== seq) return;
  if (!user) return failed(`No AniList user called "${name}". Check the spelling.`);
  if (user.id === rider?.id) return failed("That's you! Enter a friend's username to ride together.");
  let d: ListData;
  try {
    d = await gql<ListData>(LIST, { u: user.id }, { remember: false }); // nothing of theirs is kept, not even in this tab's cache
  } catch (e) {
    const status = statusOf(e), text = message(e);
    return /private/i.test(text) || status === 404 || status === 403 ? failed(`${user.name}'s list is private, so there's nothing to ride along with.`)
      : failed(`Couldn't load ${user.name}'s map: ${text}`, true);
  }
  // AniList answers a private list with an error next to the user, rather than failing the whole request
  if (!d.MediaListCollection) return failed(`${user.name}'s list is private, so there's nothing to ride along with.`);
  if (my !== seq) return;
  const entries = clean(d.MediaListCollection.lists.flatMap(l => l.entries), prefs.adult());
  const view = overlay(mine, entries);
  // your lines keep the colors they have on your own map; their lines take the palette in turn
  const color = new Map(lines.flatMap(l => l.stations.map(s => [s.id, l.color] as const)));
  view.lines.forEach((l, i) => (l.color = l.stations.map(s => color.get(s.id)).find(Boolean) || PALETTE[i % PALETTE.length]));
  view.theirs.forEach((l, i) => (l.color = PALETTE[i % PALETTE.length]));
  const format = d.User?.mediaListOptions?.scoreFormat;
  const compat = compatibility({ entries: mine, format: myFormat }, { entries, format });
  friend = { name: user.name, state: 'ready', user, format, entries, view, compat, picks: rideTogether(mine, entries) };
  address(user.name);
  carriage();
}

function leave(): void {
  ++seq;
  friend = null;
  address(null);
  carriage();
  $maybe('#with')?.focus();
}

// What changes around the map while a friend rides along: a Shared lines filter, a legend for who rode what,
// and Rewind, which only knows your dates, switched off.
function tools(): void {
  const f = aboard();
  if (!f && filter === 'shared') filter = 'all';
  $('.map-tools .chips', page).innerHTML = chips();
  $maybe('#legend-who')?.remove();
  if (f) {
    const who = [['both', 'You both rode'], ['me', 'You rode'], ['friend', `${f.name} rode`]] as const;
    $('.map-tools').insertAdjacentHTML('afterend', `<div class="legend legend-who" id="legend-who">${who.map(([w, l]) =>
      `<span><svg viewBox="-6 0 36 24" width="27" height="18">${riderMarker({ who: w, state: 'done' }, 12, 12, '#00a7db')}</svg>${esc(l)}</span>`).join('')}</div>`);
  }
  const rw = $maybe<HTMLInputElement>('#rw');
  if (rw) {
    if (f) { stop(); year = null; rw.value = String(NOW); $('#rw-year').textContent = 'Now'; rw.setAttribute('aria-valuetext', 'Now'); }
    rw.disabled = $<HTMLButtonElement>('#rw-play').disabled = !!f;
    $('.rewind').classList.toggle('off', !!f);
  }
}
const chips = () => ([['all', 'All lines'], ...(riding() ? [['shared', 'Shared lines']] : []), ['open', 'Unfinished'], ['complete', 'End to end']] as [string, string][]).map(([k, l]) =>
  `<label><input type="radio" name="f" value="${k}"${k === filter ? ' checked' : ''}><span>${l}</span></label>`).join('');

// ---- shared carriage: compatibility and ride together -----------------------
const SCALE: Readonly<Record<ScoreFormat, string>> = { POINT_100: '100-point', POINT_10_DECIMAL: '10-point decimal', POINT_10: '10-point', POINT_5: '5-star', POINT_3: '3-face' };
const step = (f: ScoreFormat | null | undefined) => (f ? STEP[f] : 0);
const plural = (n: number, one: string, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;
// The score on an LED board, then how it was reached.
function score(f: Ready): string {
  const c = f.compat, them = esc(f.name);
  const row = (label: string, got: number, of: number, why: string) => `<li><span>${label}</span><b>${got}<small>/${of}</small></b><div class="bar" aria-hidden="true"><i style="width:${(100 * got) / of}%"></i></div><p>${why}</p></li>`;
  const common = `${plural(c.shared, 'show')} you've both ridden, of your ${c.mine.toLocaleString()} and ${them}'s ${c.theirs.toLocaleString()} (${Math.round(100 * c.overlap)}% overlap).`;
  let why: string;
  if (c.basis === null) why = `<p class="compat-note">Too little in common to judge: ${plural(c.shared, 'show')} you've both ridden, and it takes ${MIN_SHARED}.</p>`;
  else if (c.basis === 'overlap') why = `<ul class="compat-why">${row('Shows in common', c.points.overlap, 100, common)}</ul>
      <p class="compat-note">Scores not compared: ${c.scored ? `you've both scored only ${c.scored} of these` : "you haven't both scored any of these"} and it takes ${MIN_SCORED}, so this is overlap alone.</p>`;
  else {
    const allow = Math.max(step(myFormat), step(f.format)) / 2;
    // allow is only non-zero when a format is set, so the scale named is a real one
    const coarse = step(myFormat) >= step(f.format) ? `your ${myFormat ? SCALE[myFormat] : ''}` : `${them}'s ${f.format ? SCALE[f.format] : ''}`;
    const lean = Math.round(c.lean ?? 0); // basis 'both': lean and apart are numbers
    why = `<ul class="compat-why">
      ${row('Shows in common', c.points.overlap, 50, common)}
      ${row('Score agreement', c.points.scores, 50, `${plural(Math.round(c.apart ?? 0), 'point')} apart on average, out of 100, on the ${plural(c.scored, 'show')} you both scored.${allow ? ` Differences within ${allow} count as agreeing, since ${coarse} scale can't be finer.` : ''}${Math.abs(lean) >= 3 ? ` On average you score ${plural(Math.abs(lean), 'point')} ${lean > 0 ? 'higher' : 'lower'} than ${them}.` : ''}`)}
    </ul>`;
  }
  const lines = f.view.lines.filter(l => l.shared), both = lines.reduce((a, l) => a + l.both, 0);
  return `<div class="compat">
      <div class="compat-led"><b>${c.score ?? '––'}</b><span>${c.score == null ? 'not enough to go on' : 'compatibility'}</span></div>
      <div class="compat-body">${why}<p class="hint">${plural(lines.length, 'shared line')}, ${plural(both, 'station')} you've both ridden.</p></div>
    </div>`;
}

// Shows on both Planning lists, as cards. The list only knows ids and scores, so the first few get one request
// for their covers; nothing more is fetched for the rest until asked.
const PICKS = 12;
async function together(my: number, all = false): Promise<void> {
  const el = $('#together'), f = aboard();
  if (!f) return;
  const picks = f.picks, them = esc(f.name);
  const head = `<div class="district-head"><span class="district-name">Ride together</span><span class="hint" style="margin:0">${picks.length
    ? `${plural(picks.length, 'show')} on both your Planning lists: out now first, then by AniList score` : ''}</span></div>`;
  if (!picks.length) return void (el.innerHTML = `<section class="district together">${head}<p class="hint">Nothing on both your Planning lists yet. Add something you'd both like, then come back with ${them}.</p></section>`);
  const ids = picks.slice(0, all ? 50 : PICKS).map(m => m.id);
  if (!all) el.innerHTML = `<section class="district together">${head}<div class="loading"><div class="train" aria-hidden="true"><i></i><i></i><i></i></div></div></section>`;
  let media: CardMedia[];
  try {
    const d = await gql<{ Page: { media: CardMedia[] } }>(`query($ids:[Int]){ Page(perPage:50){ media(id_in:$ids,type:ANIME){ ${CARD} } } }`, { ids }, { remember: false });
    const by = new Map(d.Page.media.map(m => [m.id, m]));
    media = ids.map(id => by.get(id)).filter((m): m is CardMedia => !!m);
  } catch (e) {
    if (my === seq) el.innerHTML = `<section class="district together">${head}<p class="carriage-error" role="alert">Couldn't load the picks: ${esc(message(e))}</p></section>`;
    return;
  }
  if (my !== seq || !riding()) return;
  const onShared = new Set(f.view.lines.filter(l => l.shared).flatMap(l => l.stations.map(s => s.id)));
  const more = picks.length > media.length && !all;
  el.innerHTML = `<section class="district together">${head}
      <div class="row">${media.map(m => card(m, null, onShared.has(m.id) ? '<span class="match">On a line you share</span>' : '')).join('')}</div>
      ${more ? `<button class="btn ghost their-more" type="button" data-all>Show ${picks.length > 50 ? 'the top 50' : `all ${picks.length}`}</button>` : ''}
    </section>`;
  $maybe('[data-all]', el)?.addEventListener('click', () => void together(my, true));
}

// The "Ride with a friend" box, and once a friend is aboard, who it is.
function carriage(): void {
  const el = $maybe('#carriage');
  if (!el) return;
  const avatar = (u: Pick<User, 'avatar'> | null | undefined) => `<span class="car-face"${safeUrl(u?.avatar?.large) ? ` style="background-image:url('${safeUrl(u?.avatar?.large)}')"` : ''}></span>`;
  if (friend?.state === 'ready' || friend?.state === 'loading') {
    el.innerHTML = `<div class="carriage-card${friend.state === 'loading' ? ' loading-car' : ''}">
      <div class="coupled" aria-hidden="true">${avatar(rider)}<i></i>${avatar(friend.state === 'ready' ? friend.user : null)}</div>
      <p class="carriage-who"><b>${esc(rider?.name)}</b> <span>×</span> <b>${esc(friend.name)}</b></p>
      <button class="btn ghost carriage-leave" type="button">Ride alone</button>
      <div class="carriage-body">${friend.state === 'loading' ? `<p class="hint" role="status">Fetching ${esc(friend.name)}'s map…</p>`
        : score(friend)}</div>
    </div>`;
    $('.carriage-leave', el).onclick = leave;
    if (riding()) void together(seq); else $('#together').innerHTML = '';
    tools();
    draw();
    return;
  }
  el.innerHTML = `<form class="carriage-form">
      <label for="with">Ride with a friend</label>
      <div class="inline-form"><input id="with" name="with" placeholder="Their AniList username" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(friend?.name || '')}" required>
        <button class="btn ghost">Ride together</button></div>
      ${friend?.state === 'error' ? `<p class="carriage-error" role="alert">${esc(friend.msg)}${friend.retry ? ' <button class="linkish" type="button" data-retry>Retry</button>' : ''}</p>`
        : '<p class="hint">See the lines you share, how well your tastes match, and what you could watch together.</p>'}
    </form>`;
  $('#together').innerHTML = '';
  const form = $<HTMLFormElement>('form', el);
  form.onsubmit = e => { e.preventDefault(); void board((form.elements.namedItem('with') as HTMLInputElement).value); };
  $maybe('[data-retry]', el)?.addEventListener('click', () => { if (friend) void board(friend.name); });
  tools();
  draw();
}

function render(user: Rider): void {
  const first = firstYear(lines);
  page.innerHTML = `
    <section class="fy-hero map-hero">
      <p class="hint" style="margin:0">${esc(user.name)}'s</p>
      <h1>Metro map</h1>
      <div class="sync-sum map-sum" id="sum"></div>
      <div class="carriage" id="carriage"></div>
      <div class="map-svc">
        <div class="seg" role="group" aria-label="Stops">${Object.entries(SERVICES).map(([k, l]) => `<button data-svc="${k}">${l}</button>`).join('')}</div>
        <p class="hint" id="svc-note"></p>
      </div>
      ${first && first < NOW ? `<div class="rewind">
        <button class="rw-play" id="rw-play" type="button" aria-label="Play your map through the years">▶</button>
        <label for="rw">Rewind</label>
        <input type="range" id="rw" min="${first}" max="${NOW}" step="1" value="${NOW}" aria-valuetext="Now">
        <b id="rw-year" aria-live="polite">Now</b>
      </div>
      <p class="hint" id="rw-note"></p>` : ''}
      <div class="map-tools">
        <div class="chips" role="radiogroup" aria-label="Show">${chips()}</div>
        <div class="legend">${(['done', 'here', 'planned', 'unridden', 'dropped', 'soon'] as const).map(s => `<span><svg viewBox="0 0 24 24" width="18" height="18">${marker(s, 12, 12, '#00a7db')}</svg>${STATE[s]}</span>`).join('')}</div>
      </div>
    </section>
    <div id="together"></div>
    <div id="map"></div>`;
  $('.map-tools .chips', page).addEventListener('change', e => { filter = (e.target as HTMLInputElement).value; draw(); });
  $maybe('#rw')?.addEventListener('input', e => { stop(); setYear(Number((e.target as HTMLInputElement).value)); });
  $maybe('#rw-play')?.addEventListener('click', () => (playing ? stop() : play()));
  $('.map-svc .seg', page).addEventListener('click', e => {
    const b = closest(e, '[data-svc]'), v = b?.dataset['svc'];
    if (!isLevel(v)) return;
    svc = v;
    const p = qs(); p.set('stops', svc); history.replaceState(null, '', `?${p}`);
    draw();
  });
  $('#map', page).addEventListener('click', e => { if (closest(e, '[data-more]')) { allTheirs = true; draw(); } });
  carriage();
}

const keep = (l: Line & { shared?: boolean }) => filter === 'all' || (filter === 'shared' ? l.shared : filter === 'complete' ? l.complete : !l.complete);

function setYear(y: number): void {
  year = y >= NOW ? null : y;
  const rw = $<HTMLInputElement>('#rw');
  rw.value = String(y);
  rw.setAttribute('aria-valuetext', year ? String(year) : 'Now');
  $('#rw-year').textContent = String(year || 'Now');
  draw();
}
// ▶ plays from the first year to now, a year a second
function play(): void {
  const rw = $<HTMLInputElement>('#rw');
  let y = year && year < NOW ? year : Number(rw.min);
  $('#rw-play').textContent = '❚❚';
  $('#rw-play').setAttribute('aria-label', 'Pause');
  setYear(y);
  playing = setInterval(() => { y++; setYear(y); if (y >= NOW) stop(); }, 1000);
}
function stop(): void {
  clearInterval(playing ?? undefined);
  playing = null;
  const b = $maybe('#rw-play');
  if (b) { b.textContent = '▶'; b.setAttribute('aria-label', 'Play your map through the years'); }
}

function draw(): void {
  const el = $maybe('#map');
  if (!el) return;
  const f = aboard();
  const past = year && !f ? rewind(lines, year) : null;
  const own = (past ? past.lines : lines).map(l => ride(l, svc));
  const note = $maybe('#rw-note');
  if (note) note.textContent = f ? `Rewind is off while you ride with ${f.name}: it only knows your own dates.`
    : !past ? 'Slide back to watch your network grow, from your list\'s start and finish dates.'
    : `Your map at the end of ${year}.${past.approx ? ` ${past.approx} stop${past.approx === 1 ? ' has' : 's have'} no finish date on AniList, so ${past.approx === 1 ? 'its' : 'their'} start date (or the last time you changed the entry) stands in.` : ''}${past.siding ? ` ${past.siding} finished stop${past.siding === 1 ? '' : 's'} with no date at all wait${past.siding === 1 ? 's' : ''} in the siding until Now.` : ''}`;
  // your numbers stay yours: a friend's rides add stations to the map, not to your count
  const full = own.filter(l => l.total > 1);
  const stations = own.reduce((a, l) => a + l.total, 0), ridden = own.reduce((a, l) => a + l.done, 0);
  $('#sum').innerHTML = `
    <div><b>${full.length}</b><span>lines</span></div>
    <div><b>${ridden.toLocaleString()} / ${stations.toLocaleString()}</b><span>stations ridden</span></div>
    <div><b>${full.filter(l => l.complete).length}</b><span>lines ridden end to end</span></div>
    <div><b>${full.filter(l => l.riding).length}</b><span>lines you're on now</span></div>`;
  document.querySelectorAll<HTMLElement>('[data-svc]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset['svc'] === svc)));
  $('#svc-note').textContent = NOTE[svc];
  const width = Math.min(el.clientWidth || 1100, 1140) - 2;
  if (f) {
    const shown = f.view.lines.map(l => ride(l, svc));
    const multi = shown.filter(l => l.total > 1 && keep(l)), single = shown.filter(l => l.total === 1 && keep(l));
    el.innerHTML = overlaid(f, multi, single, width) || '<p class="empty">No lines match this filter.</p>';
    return;
  }
  const multi = own.filter(l => l.total > 1 && keep(l)), single = own.filter(l => l.total === 1 && keep(l));
  el.innerHTML = districts(multi).map(dist => district(dist, width)).join('') + locals(single) || '<p class="empty">No lines match this filter.</p>';
}

const district = <L extends Line>(dist: District<L>, width: number, opts?: (l: L) => LineLook) => `
    <section class="district">
      <div class="district-head"><span class="district-name">${dist.name ? esc(dist.name) : 'Other lines'}</span><span class="hint" style="margin:0">${dist.lines.length} line${dist.lines.length === 1 ? '' : 's'}${dist.name ? ', transfer between them here' : ''}</span></div>
      <div class="district-lines${dist.name ? ' transfer' : ''}">${dist.lines.map(l => lineSvg(l, width - 28, svc, opts?.(l))).join('')}</div>
    </section>`;
// a one-stop line as a pin; such a line always has its one station
const pin = (l: Line) => { const s = l.stations[0]; if (!s) return ''; return `<a class="local" href="anime.html?id=${s.id}" style="--c:${l.color}" title="${esc(title(s))}: ${STATE[s.state]}"><svg viewBox="0 0 24 24" width="20" height="20">${marker(s.state, 12, 12, l.color)}</svg><span>${esc(title(s))}</span></a>`; };
const locals = <L extends Line>(single: L[], show: (l: L) => string = pin) =>
  single.length ? `<section class="district"><div class="district-head"><span class="district-name">One-stop lines</span><span class="hint" style="margin:0">Single-station lines</span></div>
      <div class="locals">${single.map(show).join('')}</div></section>` : '';

// ---- shared carriage: the overlay ---------------------------------------
// Shared lines first, then the rest of your network as usual, then where your friend rides without you.
// Every station's marker says who rode it, and its tooltip what your friend's list says.
// only drawn while a friend is aboard
const tip = (s: Station) => `${STATE[s.state]} · ${friend?.name}: ${s.them ? STATUS[s.them] : 'not on their list'}`;
const lineOpts = (l: SharedLine): LineLook => ({ mark: riderMarker, tip, head: l.shared ? `<span class="tag shared-tag">${l.both ? `On board together: ${l.both}` : 'Shared'}</span>` : '' });
// a station on its own: the pill for "both" is wider than a ring, so the picture is too
const icon = (s: Parameters<typeof riderMarker>[0], color: string | undefined, h = 20) => `<svg viewBox="-6 0 36 24" width="${h * 1.5}" height="${h}" aria-hidden="true">${riderMarker(s, 12, 12, color)}</svg>`;
const onePin = (l: Line) => { const s = l.stations[0]; if (!s) return ''; return `<a class="local" href="anime.html?id=${s.id}" style="--c:${l.color}" title="${esc(`${title(s)}: ${tip(s)}`)}">${icon(s, l.color)}<span>${esc(title(s))}</span></a>`; };
const SOME = 24;
function overlaid(f: Ready, multi: SharedLine[], single: SharedLine[], width: number): string {
  const shared = multi.filter(l => l.shared), oneShared = single.filter(l => l.shared);
  const n = shared.length + oneShared.length;
  let html = n ? `<section class="district shared-lines">
      <div class="district-head"><span class="district-name">Shared lines</span><span class="hint" style="margin:0">${n} line${n === 1 ? '' : 's'} you've both ridden</span></div>
      <div class="district-lines">${shared.map(l => lineSvg(l, width - 28, svc, lineOpts(l))).join('')}</div>
      ${oneShared.length ? `<div class="locals">${oneShared.map(onePin).join('')}</div>` : ''}
    </section>` : filter === 'shared' ? `<p class="empty">You and ${esc(f.name)} haven't ridden any of the same lines yet.</p>` : '';
  html += districts(multi.filter(l => !l.shared)).map(dist => district(dist, width, lineOpts)).join('') + locals(single.filter(l => !l.shared), onePin);
  if (filter !== 'all') return html;
  // their lines, everything they've boarded (watching, paused and dropped too), by how far they've ridden them
  const theirs = apart(f.view.theirs.map(l => ride(l, svc)));
  if (!theirs.length) return html;
  return html + `<section class="district their-lines">
      <div class="district-head"><span class="district-name">Where ${esc(f.name)} rides without you</span><span class="hint" style="margin:0">${theirs.length} line${theirs.length === 1 ? '' : 's'} you've never been on</span></div>
      <div class="locals">${(allTheirs ? theirs : theirs.slice(0, SOME)).map(l => `<a class="local" href="line.html?id=${l.anchor.id}&stops=${svc}" style="--c:${l.color}" title="${esc(`${title(l.anchor)}: ${f.name} has boarded ${l.rode} of ${l.total} stations, finished ${l.done}`)}">${icon({ who: 'friend' }, l.color)}<span>${esc(title(l.anchor))}</span><small>${l.rode}/${l.total}</small></a>`).join('')}</div>
      ${!allTheirs && theirs.length > SOME ? `<button class="btn ghost their-more" type="button" data-more>Show all ${theirs.length}</button>` : ''}
    </section>`;
}

function debounce(fn: () => void, ms: number): () => void { let t: ReturnType<typeof setTimeout> | undefined; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; }

boot().catch((e: unknown) => fail(page, e));
