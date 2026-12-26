import { prefs } from '../shell/prefs.js';
import { me } from '../../backend/account/index.js';
import { header } from '../shell/header.js';
import { $, qs } from '../shell/dom.js';
import { esc } from '../shell/escape.js';
import { cards } from '../shell/card-grid.js';
import { message, fail, toast } from '../shell/messages.js';
import { textOnly } from '../brand/kodama.js';
import { adultGate } from '../shell/adult-gate.js';
import { isTicket, ticket as ticketClass, tickets, chosenTicket, filterOptions, browse, type BrowseChoice } from '../../backend/discovery/index.js';

header();
const form = $<HTMLFormElement>('#filters');
// the form's named controls, read as the DOM allows: form.elements.<name> (undefined when there's no such control)
const field = (k: string) => (form.elements as unknown as Partial<Record<string, HTMLInputElement>>)[k];
let state: Partial<Record<string, string>> = Object.fromEntries(qs()); // what the address asked for, until Clear filters
let tags = (state['tags'] || '').split(',').filter(Boolean);
let page = 1, seq = 0;

async function setup(): Promise<void> {
  const { genres, tags: tagNames, known } = await filterOptions({ adult: prefs.adult });
  const chosen = (state['genres'] || '').split(',');
  $('#genres').innerHTML = genres.map(g => `<label><input type="checkbox" name="genre" value="${esc(g)}"><span>${esc(g)}</span></label>`).join('');
  $('#tag-list').innerHTML = tagNames.map(t => `<option value="${esc(t)}">`).join('');
  $('#tag-input').addEventListener('change', e => {
    const input = e.target as HTMLInputElement, v = input.value.trim();
    if (known.has(v) && !tags.includes(v)) { tags.push(v); renderTags(); void search(); }
    input.value = '';
  });
  const ticket = chosenTicket(state['ticket'], prefs.adult()), usual = chosenTicket(undefined, prefs.adult());
  $('#tickets').innerHTML = tickets(prefs.adult()).map(([k, t]) => `<label><input type="radio" name="ticket" value="${k}"${usual === k ? ' checked' : ''}><span>${t.label}</span></label>`).join('');
  // what the address asks for is set on the controls, not written into them: form.reset() goes back to what is written
  for (const el of form.querySelectorAll<HTMLInputElement>('[name="genre"]')) el.checked = chosen.includes(el.value);
  for (const el of form.querySelectorAll<HTMLInputElement>('[name="ticket"]')) el.checked = el.value === ticket;
  $('#unlock').hidden = prefs.adult();
  $('#unlock').onclick = adultGate;
  me().then(u => { $('#fresh-wrap').hidden = !u; const fresh = field('fresh'); if (u && state['fresh'] && fresh && !fresh.checked) { fresh.checked = true; void search(); } }, () => {}); // unreadable: no "new to me" (it needs your list)
  for (const k of ['q', 'format', 'status', 'season', 'year', 'score', 'sort']) { const v = state[k], el = field(k); if (v && el) el.value = v; }
  renderTags();
  void search();
}

function renderTags() {
  $('#tags').innerHTML = tags.map(t => `<label><input type="checkbox" checked data-tag="${esc(t)}"><span>${esc(t)} ✕</span></label>`).join('');
}
$('#tags').addEventListener('change', e => { const tag = (e.target as HTMLElement).dataset['tag']; tags = tags.filter(t => t !== tag); renderTags(); void search(); });

function read(): { fresh: boolean; choice: BrowseChoice } {
  const f = new FormData(form);
  const get = (k: string) => f.get(k) as string | null; // the form has no file inputs
  const tk = get('ticket') || 'mature', key = isTicket(tk) ? tk : 'mature', ticket = ticketClass(key, prefs.adult());
  const fresh = !!get('fresh');
  const genres = f.getAll('genre') as string[];
  const score = Number(get('score'));
  $('#score-val').textContent = score ? `${score}%+` : 'any';
  $('#ticket-note').textContent = ticket.note + (ticket.genre_not_in.length ? '. Estimated from tags; AniList has no official age rating.' : '.');
  const url = new URLSearchParams();
  const put = (k: string, v: string | number | null) => { if (v) url.set(k, String(v)); };
  put('q', get('q')); put('genres', genres.join(',')); put('tags', tags.join(','));
  put('format', get('format')); put('status', get('status')); put('season', get('season'));
  put('year', get('year')); put('score', score || ''); put('sort', get('sort'));
  if (tk !== 'mature') put('ticket', tk);
  if (fresh) put('fresh', '1');
  document.body.classList.toggle('night', tk === 'adult');
  $('#title').textContent = tk === 'adult' ? 'Last train' : 'Explore';
  history.replaceState(null, '', url.size ? `?${url}` : location.pathname);
  const active = [...url.keys()].filter(k => k !== 'sort').length;
  $('#toggle').textContent = active ? `Filters (${active})` : 'Filters';
  return {
    fresh,
    choice: { q: get('q'), genres, tags, ticket: key, format: get('format'), status: get('status'), season: get('season'), year: Number(get('year')), score, sort: get('sort') },
  };
}

async function search(more = false) {
  const my = ++seq, current = () => my === seq;
  // the page number is only committed once that page is on screen, so a failed load-more is retried, not skipped
  const next = more ? page + 1 : 1;
  const { fresh, choice } = read();
  const results = $('#results'), btn = $<HTMLButtonElement>('#more');
  if (!more) results.style.opacity = '.4';
  btn.disabled = true;
  try {
    const { media, pageInfo } = await browse(choice, { adult: prefs.adult, page: next, fresh });
    if (!current()) return;
    // cards() guards its own write, but a newer search can start before this line resumes
    if (!await cards(results, media, { append: more, current }) || !current()) return;
    page = next;
    textOnly(false); // an earlier search may have failed
    if (!more && !media.length) results.innerHTML = '<p class="empty">Nothing matches every filter. Try removing a genre or tag.</p>';
    btn.hidden = !pageInfo.hasNextPage;
  } catch (e) {
    if (!current()) return;
    // a failed load-more keeps what is already shown; the button stays so the rider can try again
    if (more) toast(`More results didn't load. ${message(e)}`);
    else { fail(results, e); btn.hidden = true; }
  } finally {
    // a newer search owns the results and the button now
    if (current()) { results.style.opacity = '1'; btn.disabled = false; }
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;
form.addEventListener('input', e => {
  const el = e.target as HTMLInputElement;
  if (el.id === 'tag-input' || el.dataset['tag']) return;
  clearTimeout(timer);
  // ponytail: 600ms debounce keeps us under AniList's 30 req/min while sliding
  timer = setTimeout(() => void search(), el.type === 'search' || el.type === 'range' || el.type === 'number' ? 600 : 150);
});
form.addEventListener('submit', e => e.preventDefault());
// no control in the form may be called "reset" (id or name): it would take the method's place
$('#clear-filters').onclick = () => {
  clearTimeout(timer); // a search still waiting for the typing to stop would only repeat this one
  state = {}; // setup() may not have put the address's filters in yet
  form.reset(); tags = []; renderTags(); void search();
};
$('#more').onclick = () => void search(true);
$('#toggle').onclick = () => form.classList.toggle('open');
new IntersectionObserver(([e]) => { if (e?.isIntersecting && !$('#more').hidden && !$<HTMLButtonElement>('#more').disabled) void search(true); }, { rootMargin: '400px' }).observe($('#more'));

setup().catch(e => fail($('#results'), e));
