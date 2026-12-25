// Liveries (themes). The colors live in css/style.css as [data-theme] blocks, each with a light mode; boot.ts
// puts the saved choice on <html> before the page paints. This module changes them and draws the picker.
import { store } from '../../platform/storage.js';
import { matchWindowLook } from '../../platform/window.js';

declare global { interface WindowEventMap { livery: Event } }

export type Mode = 'light' | 'dark';
// [id, name, name of its light mode when it has its own]
type Livery = readonly [id: string, name: string, light?: string];
export const LIVERIES: readonly (readonly [group: string, liveries: readonly Livery[]])[] = [
  ['Animetro', [['last-train', 'Last Train', 'Morning Commute']]],
  ['Kodama', [['shadow-play', 'Shadow Play'], ['signal', 'Signal'], ['night-network', 'Night Network'], ['paper-lantern', 'Paper Lantern']]], // one for each of Kodama's packs (docs/brand.md), with the pack's id
  ['Anime', [['unit-01', 'Evangelion Unit-01'], ['spirited-away', 'Spirited Away'], ['your-name', 'Your Name'], ['akira', 'Akira'],
    ['cowboy-bebop', 'Cowboy Bebop'], ['demon-slayer', 'Demon Slayer'], ['jujutsu-kaisen', 'Jujutsu Kaisen'], ['one-piece', 'One Piece'],
    ['sailor-moon', 'Sailor Moon'], ['frieren', 'Frieren']]],
  ['Catppuccin', [['mocha', 'Mocha', 'Latte'], ['macchiato', 'Macchiato', 'Latte'], ['frappe', 'Frappé', 'Latte']]],
  ['Editor classics', [['dracula', 'Dracula', 'Alucard'], ['nord', 'Nord'], ['tokyo-night', 'Tokyo Night', 'Tokyo Day'],
    ['gruvbox', 'Gruvbox'], ['rose-pine', 'Rosé Pine', 'Rosé Pine Dawn'], ['solarized', 'Solarized']]],
];
const IDS = new Set(LIVERIES.flatMap(([, ls]) => ls.map(l => l[0])));
const root = () => document.documentElement;

export const livery = (): string => { const t = root().dataset['theme']; return t && IDS.has(t) ? t : 'last-train'; };
export const mode = (): Mode => (root().dataset['mode'] === 'light' ? 'light' : 'dark');

export function setLivery(id: string | undefined): void {
  if (!id || !IDS.has(id)) return;
  root().dataset['theme'] = id;
  store.set('animetro.theme', id === 'last-train' ? null : id);
  changed();
}

export function setMode(m: Mode): void {
  root().dataset['mode'] = m;
  store.set('animetro.mode', m);
  changed();
}

// Tell the page that the colors changed, and the Mac app's window and the browser's theme-color, so the title bar and
// background match.
function changed(): void {
  dispatchEvent(new Event('livery'));
  tellApp();
}
export function tellApp(): void {
  const bg = getComputedStyle(root()).getPropertyValue('--night').trim();
  if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
  matchWindowLook(mode(), bg);
}

// The picker on My pass (names are fixed strings above, so no escaping needed). Each swatch shows the livery's dark half and light half, drawn by the livery's own CSS.
export function picker(el: HTMLElement): void {
  const half = (id: string, m: Mode) => `<span class="lv-half" data-theme="${id}" data-mode="${m}"><i class="lv-card"><i></i><i></i></i><i class="lv-btn"></i></span>`;
  const draw = () => {
    const cur = livery(), lit = mode() === 'light', focused = el.contains(document.activeElement);
    el.innerHTML = `
      <div class="section-head"><h2>Livery</h2><span class="hint" style="margin:0">Paint the whole app. ${lit ? 'Light' : 'Dark'} mode now; switch with the ${lit ? '☾' : '☀'} button at the top of any page.</span></div>
      ${LIVERIES.map(([group, list]) => `
        <h3 class="lv-group">${group}</h3>
        <div class="liveries" role="group" aria-label="${group}">${list.map(([id, name, light]) => `
          <button class="livery" aria-pressed="${id === cur}" data-livery="${id}">
            <span class="lv-swatch">${half(id, 'dark')}${half(id, 'light')}</span>
            <b>${name}</b>
            ${light ? `<small>Light mode: ${light}</small>` : ''}
          </button>`).join('')}</div>`).join('')}`;
    if (focused) el.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
  };
  el.addEventListener('click', e => {
    const b = (e.target as Element | null)?.closest<HTMLElement>('[data-livery]');
    if (b) setLivery(b.dataset['livery']);
  });
  addEventListener('livery', draw);
  draw();
}
