import { title, finalCountAt } from '../../backend/integrations/anilist/media.js';
import { prefs } from '../shell/prefs.js';
import { header } from '../shell/header.js';
import { $ } from '../shell/dom.js';
import { esc } from '../shell/escape.js';
import { countdown } from '../shell/labels.js';
import { cards } from '../shell/card-grid.js';
import { cover, tint } from '../shell/cards.js';
import { fail } from '../shell/messages.js';
import { searchBox } from '../shell/search-box.js';
import { whatsOn } from '../../backend/discovery/index.js';

header();
searchBox($<HTMLInputElement>('#q'), m => (location.href = `line.html?id=${m.id}`));

// Mood "lines": each one is a preset for the Explore page.
const MOODS: (readonly [line: string, letter: string, name: string, blurb: string, query: string])[] = [
  ['ginza', 'G', 'Hype', 'Big fights, bigger speeches', 'genres=Action&tags=Shounen&sort=POPULARITY_DESC'],
  ['marunouchi', 'M', 'Heartbreak', 'Bring tissues', 'genres=Drama&tags=Tragedy&sort=SCORE_DESC'],
  ['tozai', 'T', 'Cozy', 'Low stakes, warm tea', 'tags=Iyashikei&sort=SCORE_DESC'],
  ['chiyoda', 'C', 'Mind games', 'You will pause to think', 'genres=Psychological&sort=SCORE_DESC'],
  ['yurakucho', 'Y', 'Laugh track', 'Pure comedy', 'genres=Comedy&sort=SCORE_DESC'],
  ['hanzomon', 'Z', 'Butterflies', 'Romance, slow or fast', 'genres=Romance&sort=POPULARITY_DESC'],
  ['namboku', 'N', 'Other worlds', 'Isekai and beyond', 'tags=Isekai&sort=POPULARITY_DESC'],
  ['fukutoshin', 'F', 'Night shift', 'Horror and dread', 'genres=Horror&sort=SCORE_DESC'],
  ['hibiya', 'H', 'Underdogs', 'Sports, sweat, comebacks', 'genres=Sports&sort=SCORE_DESC'],
  ...(prefs.adult() ? [['marunouchi', 'L', 'Last train', 'Hentai and 18+, after dark', 'ticket=adult&sort=POPULARITY_DESC'] as const] : []),
];
$('#moods').innerHTML = MOODS.map(([c, l, name, blurb, q]) => `
  <a class="mood" href="explore.html?${q}" style="--c:var(--${c})">
    <span class="roundel" aria-hidden="true">${l}</span>
    <span><b>${name}</b><small>${blurb}</small></span>
  </a>`).join('');

whatsOn({ adult: prefs.adult, now: Math.floor(Date.now() / 1000) }).then(async d => {
  await cards($('#trending'), d.trending);
  $('#soon').innerHTML = d.soon().map(a => `
    <a class="journey" href="anime.html?id=${a.media.id}" style="--c:${tint(a.media, 'var(--led)')}">
      <img src="${cover(a.media, 'medium')}" alt="" loading="lazy">
      <div><b>${esc(title(a.media))}</b>
        <small>Episode ${a.episode}${finalCountAt(a.media, a.episode) ? ` of ${a.media.episodes}` : ''}</small>
        <div class="countdown" data-at="${a.airingAt}">${countdown(a.airingAt - Date.now() / 1000)}</div></div>
    </a>`).join('') || '<p class="empty">Nothing popular airing in the next few hours.</p>';
}).catch(e => fail($('#trending'), e));

setInterval(() => document.querySelectorAll<HTMLElement>('[data-at]').forEach(el => (el.textContent = countdown(Number(el.dataset['at']) - Date.now() / 1000))), 1000);
