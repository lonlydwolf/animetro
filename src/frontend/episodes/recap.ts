// Welcome Back Carriage: when you come back to a show, where you stopped and what happened in your last two
// stops (Kitsu's episode summaries, opened one at a time). Paused shows always get it; shows you're watching
// get it on request, or always if you opt in (home page: Recaps on). Which and what is backend/episodes/recap.ts.
import { store } from '../../platform/storage.js';
import { finalCount } from '../../backend/integrations/anilist/media.js';
import { esc, safeUrl } from '../shell/escape.js';
import { ago, epTitle, kitsuId, lastStops, stopsFromKitsu, type FindKitsu, type KitsuEpisode, type RecapEntry, type RecapMedia } from '../../backend/episodes/index.js';

const KEY = 'animetro.recap';
export const recapOn = () => store.get(KEY) === '1';
export const setRecap = (on: boolean): void => store.set(KEY, on ? '1' : null);

// Each panel's latest call, so an older one that finishes later doesn't draw over it.
const latest = new WeakMap<Element, number>();

// Fills `el` with the panel for `entry` on `media` (its final count and next airing episode come from AniList).
// Pass a remembering `kitsuId` to skip the Kitsu id lookup on every redraw.
export async function recapPanel(el: HTMLElement, media: RecapMedia, entry: RecapEntry, { kitsuId: findKitsu = kitsuId }: { kitsuId?: FindKitsu } = {}): Promise<void> {
  const p = entry.progress ?? 0, total = finalCount(media), gen = (latest.get(el) ?? 0) + 1; // a newer call wins
  latest.set(el, gen);
  const when = entry.status === 'PAUSED' ? `paused ${ago(entry.updatedAt)}` : `last logged ${ago(entry.updatedAt)}`;
  el.hidden = false;
  el.innerHTML = `
    <div class="recap-head"><span class="recap-icon" aria-hidden="true">↩</span>
      <div><h2 id="recap-h" tabindex="-1">Welcome back aboard</h2>
      <p class="hint" style="margin:0">You stopped after episode ${p}${total ? ` of ${total}` : ''}${entry.updatedAt ? `, ${when}` : ''}.</p></div></div>
    <p class="hint" id="recap-wait">Fetching your last stops…</p>`;
  let k = new Map<number, KitsuEpisode>();
  try { k = await stopsFromKitsu(media, p, findKitsu); } catch { /* Kitsu down: titles and summaries just stay empty */ }
  if (latest.get(el) !== gen) return;
  const nextN = p + 1, aired = media.status === 'NOT_YET_RELEASED' ? 0 : media.nextAiringEpisode ? media.nextAiringEpisode.episode - 1 : Infinity;
  const next = !total || nextN <= total ? nextN : null;
  const stops = lastStops(p), summed = stops.some(n => k.get(n)?.description), fromKitsu = summed || stops.some(n => epTitle(k.get(n)));
  // main characters' faces: the fastest reminder of who's who when you watch a lot of shows at once
  const cast = (media.characters?.edges || []).filter(c => c.role === 'MAIN').slice(0, 6);
  const wait = el.querySelector('#recap-wait');
  if (!wait) return; // redrawn meanwhile by something else
  wait.outerHTML = `
    <ol class="recap-stops">${stops.map(n => {
      const e = k.get(n), thumb = safeUrl(e?.thumbnail?.original);
      return `<li>
        ${thumb ? `<img src="${thumb}" alt="" loading="lazy">` : `<span class="recap-n">${n}</span>`}
        <div><small>Episode ${n}${n === p ? ' · where you stopped' : ''}</small><b>${esc(epTitle(e) || `Episode ${n}`)}</b>
          ${e?.description ? `<details><summary>What happened</summary><p>${esc(e.description)}</p></details>` : ''}</div>
      </li>`;
    }).join('')}</ol>
    ${summed ? '' : '<p class="hint" style="margin:0">No episode summaries for this show yet; the synopsis below is the next best reminder.</p>'}
    ${cast.length ? `<div class="recap-cast"><small>Who's who</small><ul>${cast.map(c => `
      <li>${safeUrl(c.node?.image?.medium) ? `<img src="${safeUrl(c.node?.image?.medium)}" alt="" loading="lazy">` : ''}<span>${esc(c.node?.name?.full)}</span></li>`).join('')}</ul></div>` : ''}
    ${next ? `<p class="recap-next">Next stop: <b>Episode ${next}${epTitle(k.get(next)) ? ` · ${esc(epTitle(k.get(next)))}` : ''}</b>${next > aired ? ' (not aired yet)' : ''}</p>` : ''}
    ${fromKitsu ? '<p class="hint" style="margin:0">Episode titles and summaries from <a href="https://kitsu.app" target="_blank" rel="noopener">Kitsu</a>. The next stop stays a mystery.</p>' : ''}`;
}
