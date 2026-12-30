// The header on every page: Kodama's mark and the name, nav, quick search, the light/dark and 18+ switches, and your pass.
import { me } from '../../backend/account/index.js';
import { watchUnconfirmed } from '../../backend/library/index.js';
import { watchOutcomes } from '../library/notice.js';
import { prefs } from './prefs.js';
import { adultGate } from './adult-gate.js';
import { $, $maybe } from './dom.js';
import { safeUrl } from './escape.js';
import { toast } from './messages.js';
import { searchBox } from './search-box.js';
import { forgetSimkl } from './simkl-leftover.js';
import { mode, setMode, tellApp } from './themes.js';
import { knownPack, packFile } from '../brand/kodama.js';
import { watchUpdates } from '../updates/updates.js';

const NAV: readonly (readonly [href: string, label: string])[] = [
  ['search.html', 'Discover'],
  ['explore.html', 'Explore'],
  ['foryou.html', 'For you'],
  ['map.html', 'My map'],
  ['history.html', 'History'],
  ['rate.html', 'Rate'],
  ['departures.html', 'Departures'],
  ['gacha.html', 'Gacha'],
];

const SUN = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const MOON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a8.5 8.5 0 1 0 11.1 11.1z" fill="currentColor"/></svg>';

export function header(): void {
  forgetSimkl();
  knownPack();
  const page = location.pathname.split('/').pop() || 'index.html';
  const el = document.createElement('header');
  el.className = 'top';
  // Ko D. Ama · a lonlydwolf line
  el.innerHTML = `
    <a class="brand" href="index.html" aria-label="Animetro home">
      <img class="kodama-mark" alt=""><img class="kodama-word" alt="Animetro">
    </a>
    <nav>${NAV.map(([href, label]) => `<a href="${href}"${href === page ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
    ${page === 'search.html' ? '' : '<div class="top-search"><input type="search" placeholder="Find a series…" aria-label="Find a series"></div>'}
    <div class="top-end">
      <button class="mode-btn" type="button"></button>
      <button class="adult-pill" aria-pressed="${prefs.adult()}" title="18+ titles are ${prefs.adult() ? 'shown' : 'hidden'}. Click to change.">18+</button>
      <a class="pass-link" href="pass.html"${page === 'pass.html' ? ' aria-current="page"' : ''}><span class="pass-avatar"></span><span class="pass-name">My pass</span></a>
    </div>`;
  document.body.prepend(el);
  const input = $maybe<HTMLInputElement>('.top-search input', el);
  if (input) searchBox(input, m => (location.href = `line.html?id=${m.id}`));
  $('.adult-pill', el).onclick = adultGate;
  // light/dark for the current livery, on every page
  const modeBtn = $('.mode-btn', el);
  const showMode = () => {
    const lit = mode() === 'light';
    for (const [img, file] of [['.kodama-mark', 'header'], ['.kodama-word', 'wordmark']] as const) {
      const i = $<HTMLImageElement>(img, el), name = `${file}-${lit ? 'light' : 'dark'}.svg`;
      if (i.dataset['packFile'] !== name) { i.dataset['packFile'] = name; i.src = packFile(name); }
    }
    modeBtn.innerHTML = lit ? MOON : SUN;
    modeBtn.setAttribute('aria-label', `Switch to ${lit ? 'dark' : 'light'} mode`);
    modeBtn.title = modeBtn.getAttribute('aria-label') ?? '';
  };
  modeBtn.onclick = () => setMode(mode() === 'light' ? 'dark' : 'light');
  addEventListener('livery', showMode);
  showMode();
  tellApp();
  watchUpdates();
  me().then(u => {
    if (!u) return;
    const avatar = u.avatar?.large;
    if (avatar && safeUrl(avatar)) $('.pass-avatar', el).style.backgroundImage = `url("${avatar}")`;
    $('.pass-avatar', el).classList.add('on');
    $('.pass-name', el).textContent = u.name;
    // list changes AniList never confirmed get their one automatic check from whichever tab does them (reconcile.ts)
    // and what that finds out is said on the page you're on if nothing there shows it (notice.ts)
    if (u.canWrite) { watchUnconfirmed(); watchOutcomes(); }
  }, () => {}); // who you are couldn't be read: the badge stays plain "My pass"; the page itself says why
  addEventListener('ratelimit', e => toast(`Pausing ${e.detail}s to stay under AniList's rate limit…`));
}
