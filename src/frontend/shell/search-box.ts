import { prefs } from './prefs.js';
import { title } from '../../backend/integrations/anilist/media.js';
import { suggestSeries, type Suggestion } from '../../backend/watch-order/index.js';
import { cover, nsfw } from './cards.js';
import { closest } from './dom.js';
import { esc } from './escape.js';
import { FORMAT } from './labels.js';

// Typeahead that searches English + romaji titles. Debounced: AniList allows only so many requests a minute.
// Enter picks the highlighted suggestion; with none (yet) it hands the typed text to `onQuery`, which by
// default opens line.html?q=, the page that finds the best match for a typed title.
export function searchBox(input: HTMLInputElement, onPick: (m: Suggestion) => void, onQuery: (q: string) => void = q => (location.href = `line.html?q=${encodeURIComponent(q)}`)): void {
  const box = document.createElement('div');
  box.className = 'suggest';
  box.setAttribute('role', 'listbox');
  input.after(box);
  input.setAttribute('autocomplete', 'off');
  // `itemsFor` is the text the suggestions were fetched for, so Enter never picks an answer to older text
  let timer: ReturnType<typeof setTimeout> | undefined, items: Suggestion[] = [], itemsFor: string | null = null, active = -1, seq = 0;

  const render = () => {
    box.innerHTML = items.map((m, i) => `
      <div class="suggest-row${i === active ? ' active' : ''}${nsfw(m)}" role="option" data-i="${i}">
        <img src="${cover(m, 'medium')}" alt="" loading="lazy">
        <div><b>${esc(title(m))}</b><small>${esc([m.isAdult ? '18+' : '', m.title?.english && m.title.romaji !== m.title.english ? m.title.romaji : '', FORMAT[m.format ?? ''], m.startDate?.year].filter(Boolean).join(', '))}</small></div>
        <a class="suggest-info" href="anime.html?id=${+m.id}" title="Details">i</a>
      </div>`).join('');
    box.classList.toggle('open', items.length > 0);
  };
  const clear = () => { items = []; itemsFor = null; active = -1; render(); };
  input.addEventListener('input', () => {
    clearTimeout(timer);
    // every keystroke (clearing too) gets a new ticket, so a slower earlier answer can't land afterwards
    const my = ++seq;
    // the old suggestions answer the old text: drop them now rather than when the new ones arrive
    clear();
    const s = input.value.trim();
    if (s.length < 2) return;
    timer = setTimeout(async () => {
      const found = await suggestSeries(s, { adult: prefs.adult() }).catch(() => null);
      if (my !== seq || !found || input.value.trim() !== s) return;
      items = found.slice(0, 7); itemsFor = s; active = items.length ? 0 : -1; render();
    }, 350);
  });
  input.addEventListener('keydown', (e: KeyboardEvent) => {
    // keys pressed while an IME is composing (Japanese, Chinese, Korean…) belong to the IME: Enter confirms the text
    if (e.isComposing || e.keyCode === 229) return;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && items.length) {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      render();
    } else if (e.key === 'Enter') {
      const s = input.value.trim();
      if (!s) return;
      e.preventDefault();
      const pick = itemsFor === s && items[active];
      // whatever is still loading must not open a dropdown over the page we're leaving
      clearTimeout(timer); ++seq;
      if (pick) onPick(pick); else onQuery(s);
    } else if (e.key === 'Escape') { clearTimeout(timer); ++seq; clear(); }
  });
  box.addEventListener('mousedown', e => {
    if (closest(e, '.suggest-info')) return;
    const row = closest(e, '.suggest-row'), pick = row && items[Number(row.dataset['i'])];
    if (pick) { e.preventDefault(); onPick(pick); }
  });
  input.addEventListener('blur', () => setTimeout(() => box.classList.remove('open'), 150));
  input.addEventListener('focus', () => { if (items.length) box.classList.add('open'); });
}
