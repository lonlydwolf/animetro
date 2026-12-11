import type { Rider } from '../../backend/integrations/anilist/types.js';
import { me } from '../../backend/account/index.js';
import { title } from '../../backend/integrations/anilist/media.js';
import { prefs } from '../shell/prefs.js';
import { isTicket, tickets, pull as pullShows, rarity, type Pulled } from '../../backend/discovery/index.js';
import { header } from '../shell/header.js';
import { $, closest } from '../shell/dom.js';
import { esc } from '../shell/escape.js';
import { FORMAT } from '../shell/labels.js';
import { nsfw, cover } from '../shell/cards.js';
import { toast } from '../shell/messages.js';
import { planBoard, ACCOUNT_CHANGED } from '../library/plan.js';

const select = (s: string) => $<HTMLSelectElement>(s);

header();
const GENRES = ['Action', 'Adventure', 'Comedy', 'Drama', 'Ecchi', 'Fantasy', 'Horror', 'Mahou Shoujo', 'Mecha', 'Music', 'Mystery', 'Psychological', 'Romance', 'Sci-Fi', 'Slice of Life', 'Sports', 'Supernatural', 'Thriller'];
const COLORS = ['ginza', 'marunouchi', 'tozai', 'chiyoda', 'yurakucho', 'hanzomon', 'namboku', 'fukutoshin', 'hibiya'];
$('#genre').innerHTML += [...GENRES, ...(prefs.adult() ? ['Hentai'] : [])].map(g => `<option>${g}</option>`).join('');
$('#ticket').innerHTML = tickets(prefs.adult()).map(([k, t]) => `<option value="${k}"${k === 'teen' ? ' selected' : ''}>${t.label}: ${t.note.toLowerCase()}</option>`).join('');
$('#dome').innerHTML = Array.from({ length: 16 }, (_, i) =>
  `<span class="capsule" style="--c:var(--${COLORS[i % COLORS.length]});left:${12 + ((i * 53) % 200)}px;top:${110 + ((i * 37) % 120)}px;transform:rotate(${i * 47}deg)"></span>`).join('');

const board = planBoard(); // what we know about your list, per show; every card of a show paints from it
let user: Rider | null | undefined;
me().then(u => { user = u; $('#fresh-wrap').hidden = !u; }, () => {}); // unknown for now: the first pull asks again

// what the machine is set to: the backend turns it into what a pull may land on
async function pull(n: number): Promise<Pulled[]> {
  const tk = select('#ticket').value;
  return pullShows(n, { ticket: isTicket(tk) ? tk : 'mature', genre: select('#genre').value, era: select('#era').value },
    { adult: prefs.adult(), fresh: $<HTMLInputElement>('#fresh').checked });
}

function reveal(list: Pulled[]): void {
  const html = list.map(m => {
    const r = rarity(m);
    return `
      <div class="pull r-${r}">
        <div class="pull-inner">
          <div class="pull-front">
            <span class="rar">${r}</span>
            <a href="anime.html?id=${m.id}" class="${nsfw(m)}"><img src="${cover(m)}" alt=""></a>
            <div class="info">
              <b>${esc(title(m))}</b>
              <small>${[FORMAT[m.format ?? ''], m.seasonYear, m.averageScore && `${m.averageScore}%`].filter(Boolean).join('  ')}</small>
              <div class="links">
                <a class="tag" href="line.html?id=${m.id}" style="text-decoration:none">Watch order</a>
                <span data-slot="${m.id}" style="display:contents">${board.slot(m.id, user?.canWrite)}</span>
              </div>
            </div>
          </div>
          <div class="pull-back">?</div>
        </div>
      </div>`;
  }).join('');
  const wrap = document.createElement('div');
  wrap.innerHTML = html;
  const nodes = [...wrap.children];
  $('#pulls').prepend(...nodes);
  nodes.forEach((el, i) => setTimeout(() => el.classList.add('flip'), 150 + i * 180));
  const best = list.map(rarity);
  if (best.includes('SSR')) setTimeout(() => toast('SSR! A hidden gem most people have never heard of.'), 300 + nodes.length * 180);
}

async function go(n: number): Promise<void> {
  const buttons = [$<HTMLButtonElement>('#one'), $<HTMLButtonElement>('#ten'), $<HTMLButtonElement>('#knob')];
  buttons.forEach(b => (b.disabled = true));
  $('#knob').classList.add('turn');
  $('#dome').classList.add('shake');
  try {
    // your list status for these shows, so a result already on your list shows that instead of + Planning
    const pulled = pull(n).then(async list => {
      user = await me().catch(() => user); // who you are couldn't be read: the board shows unknown, the pull still lands
      await board.learn(list.map(m => m.id));
      return list;
    });
    const [list] = await Promise.all([pulled, new Promise(r => setTimeout(r, 1000))]);
    reveal(list);
    list.forEach(m => paint(m.id)); // earlier pulls of the same shows catch up too
  } catch (e) { toast((e as Error).message); }
  $('#knob').classList.remove('turn');
  $('#dome').classList.remove('shake');
  buttons.forEach(b => (b.disabled = false));
}

$('#one').onclick = $('#knob').onclick = () => void go(1);
$('#ten').onclick = () => void go(10);
const paint = (id: number) => $('#pulls').querySelectorAll(`[data-slot="${id}"]`).forEach(el => (el.innerHTML = board.slot(id, user?.canWrite)));
const SAID: Partial<Record<string, string>> = {
  added: 'Added to Planning',
  listed: "It's already on your list, so nothing was changed.",
  unknown: "Couldn't confirm it isn't on your list, so nothing was changed. Check again in a moment.",
  'rate-limited': 'AniList is busy right now, so nothing was saved. Try again in a moment.',
  'account-changed': ACCOUNT_CHANGED,
};
$('#pulls').addEventListener('click', e => void pulls(e));
// + Planning on a pulled card, or checking your list again for it
async function pulls(e: Event): Promise<void> {
  const r = closest<HTMLButtonElement>(e, '[data-recheck]'), b = closest<HTMLButtonElement>(e, '[data-plan]');
  const hit = r || b;
  if (!hit || hit.disabled) return;
  const id = Number(r ? r.dataset['recheck'] : hit.dataset['plan']);
  if (r) {
    r.disabled = true;
    const s = await board.recheck(id);
    if (s === 'stale') return; // a newer check for this show paints instead
    paint(id);
    if (s === 'unknown') toast("Still couldn't check your list. Try again in a moment.");
    return;
  }
  // the card is only a hint: add() looks the show up again and saves only if it's really not on your list
  const adding = board.add(id);
  paint(id); // every + Planning for this show greys out while it checks
  try { const said = SAID[await adding]; if (said) toast(said); } catch (err) { toast((err as Error).message); }
  paint(id);
}
