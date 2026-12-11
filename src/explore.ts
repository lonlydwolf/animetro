import type { MediaTag, PageInfo } from './anilist.js';
import { gql, CARD, prefs, me, seenIds } from './api.js';
import { header, $, esc, message, qs, cards, fail, toast, adultGate, type CardMedia } from './ui.js';
import { isTicket, ticket as ticketClass, tickets, chosenTicket, ticketAdult } from './backend/discovery/index.js';

header();
const form = $<HTMLFormElement>('#filters');
// the form's named controls, read as the DOM allows: form.elements.<name> (undefined when there's no such control)
const field = (k: string) => (form.elements as unknown as Partial<Record<string, HTMLInputElement>>)[k];
const state: Partial<Record<string, string>> = Object.fromEntries(qs());
let tags = (state['tags'] || '').split(',').filter(Boolean);
let page = 1, seq = 0;

const Q = `query($page:Int,$adult:Boolean,$not:[Int],$search:String,$genre_in:[String],$tag_in:[String],$genre_not_in:[String],$tag_not_in:[String],
  $format:MediaFormat,$season:MediaSeason,$seasonYear:Int,$status:MediaStatus,$score:Int,$sort:[MediaSort]){
  Page(page:$page,perPage:30){ pageInfo{hasNextPage}
    media(type:ANIME,isAdult:$adult,id_not_in:$not,search:$search,genre_in:$genre_in,tag_in:$tag_in,genre_not_in:$genre_not_in,tag_not_in:$tag_not_in,
      format:$format,season:$season,seasonYear:$seasonYear,status:$status,averageScore_greater:$score,sort:$sort){ ${CARD} } } }`;

async function setup(): Promise<void> {
  const d = await gql<{ GenreCollection: string[]; MediaTagCollection: MediaTag[] }>(`{ GenreCollection MediaTagCollection{ name category isAdult } }`);
  const genres = d.GenreCollection.filter(g => g !== 'Hentai' || prefs.adult());
  const chosen = (state['genres'] || '').split(',');
  $('#genres').innerHTML = genres.map(g => `<label><input type="checkbox" name="genre" value="${esc(g)}"${chosen.includes(g) ? ' checked' : ''}><span>${esc(g)}</span></label>`).join('');
  $('#tag-list').innerHTML = d.MediaTagCollection.filter(t => !t.isAdult || prefs.adult()).map(t => `<option value="${esc(t.name)}">`).join('');
  const valid = new Set(d.MediaTagCollection.map(t => t.name));
  $('#tag-input').addEventListener('change', e => {
    const input = e.target as HTMLInputElement, v = input.value.trim();
    if (valid.has(v) && !tags.includes(v)) { tags.push(v); renderTags(); void search(); }
    input.value = '';
  });
  const ticket = chosenTicket(state['ticket'], prefs.adult());
  $('#tickets').innerHTML = tickets(prefs.adult()).map(([k, t]) => `<label><input type="radio" name="ticket" value="${k}"${ticket === k ? ' checked' : ''}><span>${t.label}</span></label>`).join('');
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

function read() {
  const f = new FormData(form);
  const get = (k: string) => f.get(k) as string | null; // the form has no file inputs
  const tk = get('ticket') || 'mature', ticket = ticketClass(isTicket(tk) ? tk : 'mature', prefs.adult());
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
  const or = <T>(v: T) => v || undefined;
  return {
    fresh,
    adult: genres.includes('Hentai') ? true : ticketAdult(ticket, prefs.adult()),
    search: or(get('q')),
    genre_in: or(genres.length && genres), tag_in: or(tags.length && tags),
    genre_not_in: or(ticket.genre_not_in.length && ticket.genre_not_in), tag_not_in: or(ticket.tag_not_in.length && ticket.tag_not_in),
    format: or(get('format')), status: or(get('status')), season: or(get('season')), seasonYear: or(Number(get('year'))),
    score: or(score), sort: get('q') ? ['SEARCH_MATCH', get('sort')] : [get('sort')],
  };
}

async function search(more = false) {
  const my = ++seq, current = () => my === seq;
  // the page number is only committed once that page is on screen, so a failed load-more is retried, not skipped
  const next = more ? page + 1 : 1;
  const { fresh, ...read_ } = read();
  const vars: typeof read_ & { not?: number[] } = read_;
  const results = $('#results'), btn = $<HTMLButtonElement>('#more');
  if (!more) results.style.opacity = '.4';
  btn.disabled = true;
  try {
    if (fresh) vars.not = await seenIds();
    const d = await gql<{ Page: { media: CardMedia[]; pageInfo: PageInfo } }>(Q, { ...vars, page: next });
    if (!current()) return;
    const { media, pageInfo } = d.Page;
    // cards() guards its own write, but a newer search can start before this line resumes
    if (!await cards(results, media, { append: more, current }) || !current()) return;
    page = next;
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
$('#reset').onclick = () => { form.reset(); tags = []; renderTags(); void search(); };
$('#more').onclick = () => void search(true);
$('#toggle').onclick = () => form.classList.toggle('open');
new IntersectionObserver(([e]) => { if (e?.isIntersecting && !$('#more').hidden && !$<HTMLButtonElement>('#more').disabled) void search(true); }, { rootMargin: '400px' }).observe($('#more'));

setup().catch(e => fail($('#results'), e));
