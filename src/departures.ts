import type { AiringEpisode, Media } from './anilist.js';
import { gql, me, title, listStatus, prefs, type ListBadge } from './api.js';
import { header, $, esc, countdown, cover, closest } from './ui.js';

type Departure = Pick<AiringEpisode, 'episode' | 'airingAt'> & { media: Media };

header();
const startOfDay = (off: number): Date => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + off); return d; };
// rows is null while a day is loading; seq numbers each load so only the newest one may touch the board
let day = 0, rows: Departure[] | null = null, list = new Map<number, ListBadge>(), seq = 0;

$('#days').innerHTML = Array.from({ length: 7 }, (_, i) => {
  const label = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : startOfDay(i).toLocaleDateString(undefined, { weekday: 'long' });
  return `<button data-day="${i}" aria-pressed="${i === 0}">${label}</button>`;
}).join('');

async function load() {
  const my = ++seq;
  $('#rows').innerHTML = '<tr><td colspan="5">Loading board…</td></tr>';
  rows = null;
  const from = startOfDay(day).getTime() / 1000, to = startOfDay(day + 1).getTime() / 1000;
  // A day has ~30-60 airings; fetch both pages in one request.
  const page = (n: number) => `p${n}: Page(page:${n},perPage:50){ pageInfo{hasNextPage} airingSchedules(airingAt_greater:$from,airingAt_lesser:$to,sort:TIME){
    episode airingAt media{ id isAdult popularity episodes format title{english romaji} coverImage{medium} } } }`;
  try {
    type Day = Record<'p1' | 'p2', { airingSchedules: Departure[] }>;
    const d = await gql<Day>(`query($from:Int,$to:Int){ ${page(1)} ${page(2)} }`, { from, to });
    if (my !== seq) return;
    const found = [...d.p1.airingSchedules, ...d.p2.airingSchedules].filter(a => !a.media.isAdult || prefs.adult());
    const status = await listStatus(found.map(a => a.media.id));
    // a slower answer for a day the rider has since left must not land under the new day
    if (my !== seq) return;
    rows = found; list = status;
    render();
  } catch (err) {
    if (my === seq) $('#rows').innerHTML = `<tr><td colspan="5">${esc((err as Error).message)}</td></tr>`;
  }
}

function render() {
  if (!rows) return; // still loading (or failed): leave the message on the board
  const niche = $<HTMLInputElement>('#niche').checked, mine = $<HTMLInputElement>('#mine').checked;
  const shown = rows.filter(a => (niche || (a.media.popularity ?? 0) >= 3000 || list.has(a.media.id)) && (!mine || list.has(a.media.id)));
  $('#board-count').textContent = `${shown.length} departures`;
  $('#rows').innerHTML = shown.map(a => `
    <tr data-id="${a.media.id}" data-at="${a.airingAt}" class="${list.has(a.media.id) ? 'mine' : ''}">
      <td>${new Date(a.airingAt * 1000).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</td>
      <td class="dest"><a href="anime.html?id=${a.media.id}"><img src="${cover(a.media, 'medium')}" alt="" loading="lazy">${esc(title(a.media))}</a></td>
      <td>${a.episode}${a.media.episodes ? `/${a.media.episodes}` : ''}${a.episode === a.media.episodes ? ' FINAL' : a.episode === 1 ? ' NEW' : ''}</td>
      <td class="left"></td><td class="st"></td>
    </tr>`).join('') || `<tr><td colspan="5">${mine ? 'None of your shows air this day.' : 'No departures.'}</td></tr>`;
  tick();
}

function tick() {
  const now = Date.now() / 1000;
  $('#clock').textContent = new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  document.querySelectorAll<HTMLElement>('#rows tr[data-at]').forEach(tr => {
    const left = Number(tr.dataset['at']) - now;
    tr.classList.toggle('gone', left < 0);
    $('.left', tr).textContent = left < 0 ? '' : countdown(left);
    const st = $('.st', tr);
    const [text, cls] = left < 0 ? ['Departed', 'st-gone'] : left < 1800 ? ['Boarding', 'st-boarding'] : ['On time', ''];
    if (st.textContent !== text) { st.textContent = text; st.className = 'st ' + cls; }
  });
}

$('#days').addEventListener('click', e => {
  const b = closest(e, '[data-day]');
  if (!b) return;
  day = Number(b.dataset['day']);
  document.querySelectorAll('#days button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  void load();
});
$('#rows').addEventListener('click', e => {
  const tr = closest(e, 'tr[data-id]');
  if (tr && !closest(e, 'a')) location.href = `anime.html?id=${tr.dataset['id']}`;
});
$('#niche').onchange = $('#mine').onchange = render;
me().then(u => { if (u) $('#mine-wrap').hidden = false; }, () => {}); // unreadable: no "on my list" filter

setInterval(tick, 1000);
void load();
