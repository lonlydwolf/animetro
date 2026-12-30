// Ticket stubs: every show you've completed as a ticket stub, grouped by the year you arrived. The stubs come from
// your AniList list (backend/history ticketStubs()); nothing is stored.
import type { Rider } from '../../backend/integrations/anilist/types.js';
import { me } from '../../backend/account/index.js';
import { title } from '../../backend/integrations/anilist/media.js';
import { prefs } from '../shell/prefs.js';
import { header } from '../shell/header.js';
import { $, closest } from '../shell/dom.js';
import { esc, safeUrl } from '../shell/escape.js';
import { minutes, plural, FORMAT } from '../shell/labels.js';
import { cover, tint, nsfw } from '../shell/cards.js';
import { fail } from '../shell/messages.js';
import { ticketStubs, album, serial, ordinal, type NumberedStub } from '../../backend/history/index.js';
import { stubCard, showCard } from '../sharing/share.js';
import { art, pack, textOnly } from '../brand/kodama.js';

header();
const page = $('#page');
const FIRST = 24; // stubs shown per group before "Show more"
const byId = new Map<number, NumberedStub>();
let newest: NumberedStub | undefined; // the first stub on the page: Kodama is on that one

async function boot(): Promise<void> {
  const user = await me();
  if (!user) {
    textOnly();
    page.innerHTML = `<section class="fy-hero"><h1>Ticket stubs</h1>
      <p class="hint" style="font-size:1rem;max-width:56ch">Every show you finish becomes a ticket stub you can keep and share, sorted by the year you arrived. Connect AniList (a username is enough) to punch yours.</p>
      <a class="btn" href="pass.html">Connect AniList</a></section>`;
    return;
  }
  const list = await ticketStubs(user.id, { adult: prefs.adult });
  list.forEach(s => byId.set(s.id, s));
  render(user, list);
}

function render(user: Rider, list: NumberedStub[]): void {
  const groups = album(list);
  newest = groups[0]?.stubs[0];
  const total = list.reduce((t, s) => t + (s.ride.minutes || 0), 0);
  const rewatched = list.filter(s => s.rewatch.count || s.rewatch.now).length;
  const dated = groups.filter(g => g.year != null);
  page.innerHTML = `
    <section class="fy-hero">
      <p class="hint" style="margin:0">${esc(user.name)}'s collection</p>
      <h1>Ticket stubs</h1>
      <p class="hint album-lead">Every show you've completed, punched and kept. Stubs are numbered in the order you finished them; share any one as a picture.</p>
      <div class="sync-sum map-sum">
        <div><b>${list.length.toLocaleString()}</b><span>${plural(list.length, 'stub')} collected</span></div>
        <div><b>${minutes(total)}</b><span>ridden</span></div>
        <div><b>${dated.length}</b><span>${plural(dated.length, 'year')} on the line</span></div>
        <div><b>${rewatched}</b><span>${plural(rewatched, 'show')} ridden again</span></div>
      </div>
      ${groups.length > 1 ? `<nav class="album-years" aria-label="Jump to a year">${groups.map(g =>
        `<a href="#y-${g.year ?? 'undated'}">${g.year ?? 'Undated'}<small>${g.stubs.length}</small></a>`).join('')}</nav>` : ''}
    </section>
    ${groups.map(g => `
    <section class="album-year" id="y-${g.year ?? 'undated'}" aria-labelledby="h-${g.year ?? 'undated'}">
      <div class="section-head"><h2 id="h-${g.year ?? 'undated'}">${esc(g.label)}</h2>
        <span class="hint" style="margin:0">${g.stubs.length} ${g.stubs.length === 1 ? 'stub' : 'stubs'}${g.minutes ? ` · ${minutes(g.minutes)} ridden` : ''}${g.year == null ? ' · AniList has no finish date for these' : ''}</span></div>
      <div class="stubs">${g.stubs.slice(0, FIRST).map(stub).join('')}</div>
      ${g.stubs.length > FIRST ? `<div class="more"><button class="btn ghost" type="button" data-more="${g.year ?? ''}">Show all ${g.stubs.length}</button></div>` : ''}
    </section>`).join('') || `<section><p class="empty">No completed shows on your list yet. Finish one and its stub turns up here.${art('empty', 'kodama-empty')}</p></section>`}`;

  page.addEventListener('click', e => {
    const share = closest(e, '[data-share]');
    if (share) { shareStub(user, byId.get(Number(share.dataset['share']))); return; }
    const more = closest(e, '[data-more]');
    const g = more && groups.find(x => String(x.year ?? '') === more.dataset['more']);
    if (more && g) {
      more.closest('section')?.querySelector('.stubs')?.insertAdjacentHTML('beforeend', g.stubs.slice(FIRST).map(stub).join(''));
      more.parentElement?.remove();
      still();
    }
  });
  // Another pack: every stub is drawn again, not only restyled (WebKit keeps some of the old one's text colors otherwise)
  addEventListener('kodama', () => page.querySelectorAll('.stub').forEach(el => {
    const s = byId.get(Number(el.querySelector<HTMLElement>('[data-share]')?.dataset['share']));
    if (s) el.outerHTML = stub(s);
  }));
  // Whatever can change a stub's size: its width, another pack (and a font that arrives: see skip)
  let width = 0;
  new ResizeObserver(() => requestAnimationFrame(() => { if (page.clientWidth !== width) { width = page.clientWidth; still(); } })).observe(page);
  addEventListener('kodama', still);
}

let settling = 0;
// WebKit draws a skipped stub only once it's in the window, so a quick flick would show gaps: the ones near it are never skipped
const REACH = 1.5; // windows above and below
const near = new IntersectionObserver(seen => { for (const s of seen) s.target.classList.toggle('near', s.isIntersecting); }, { rootMargin: `${REACH * 100}% 0px` });
/** Lays every stub out, and once that has settled lets the browser skip the ones far off screen (packs/shared.css). */
function still(): void {
  page.classList.remove('still');
  near.disconnect();
  page.querySelectorAll('.stub').forEach(s => near.observe(s));
  clearTimeout(settling);
  settling = window.setTimeout(skip, 200);
}
/** Each skipped stub is told its height. The browser would remember it by itself, but only from a frame it has drawn, and on a slow page there may be none yet. */
function skip(): void {
  const stubs = [...page.querySelectorAll<HTMLElement>('.stub:not(.newest)')], box = stubs[0] && getComputedStyle(stubs[0]);
  const room = box ? parseFloat(box.paddingTop) + parseFloat(box.paddingBottom) : 0;
  // Not its box on the screen, which is taller while the pointer tilts it. In 64ths of a pixel, as browsers lay out: Chromium writes only three decimals
  const heights = stubs.map(s => Math.round(parseFloat(getComputedStyle(s).height) * 64) / 64 - room);
  // A font still on its way changes them again. Asked after they're laid out, which is what sends for one; WebKit has no event for its arrival
  if (document.fonts.status === 'loading') { settling = window.setTimeout(skip, 200); return; }
  // On a slow page the observer hasn't said yet which are near, and those in the window would go blank until it does
  const reached = stubs.map(s => { const { top, bottom } = s.getBoundingClientRect(); return bottom > -REACH * innerHeight && top < (1 + REACH) * innerHeight; });
  stubs.forEach((s, i) => { s.style.containIntrinsicHeight = `${heights[i]}px`; s.classList.toggle('near', reached[i]); });
  void page.offsetHeight; // laid out with them first: WebKit sometimes misses them if skipping starts in the same go
  page.classList.add('still');
}

const kindOf = (s: NumberedStub): string => [FORMAT[s.media.format ?? ''], s.route.single ? '' : s.route.stops ? `${s.route.stops} stops` : ''].filter(Boolean).join(' · ');
// the stamp prints 再 ("again") and how many times; the words are for screen readers and on hover
const rewatchOf = (s: NumberedStub): [stamp: string, words: string] | null => (s.rewatch.now ? ['Now', 'Riding it again now'] : s.rewatch.count
  ? [s.rewatch.count > 1 ? `×${s.rewatch.count}` : 'Again', `Rewatched ${s.rewatch.count === 1 ? 'once' : `${s.rewatch.count} times`}`] : null);
const rideOf = (s: NumberedStub): string => (s.ride.minutes ? `${s.ride.estimated ? '~' : ''}${minutes(s.ride.minutes)}` : '');

function stub(s: NumberedStub): string {
  const m = s.media, name = title(m), kind = kindOf(s), rewatch = rewatchOf(s), first = pack().coverFirst;
  const picture = `<a class="stub-cover" href="anime.html?id=${m.id}" tabindex="-1"><img src="${cover(m)}" alt="" loading="lazy"></a>`;
  return `
    <article class="stub${s === newest ? ' newest' : ''}${s.arrived ? '' : ' undated'}${nsfw(m)}" style="--cover:${tint(m, 'var(--platform)')}" aria-label="${esc(`Stub ${s.no}: ${name}`)}"><div class="stub-paper">
      ${first ? picture : ''}
      <div class="stub-main">
        <p class="stub-top"><span class="stub-brand">Animetro</span><span>${esc(kind)}</span><span class="stub-no">KDA-${serial(s.no)}</span></p>
        <h3><a href="anime.html?id=${m.id}">${esc(name)}</a></h3>
        <div class="stub-route${s.route.single ? ' single' : ''}">
          <span><small>From</small><b>${esc(s.route.origin)}</b></span>
          <i aria-hidden="true"></i>
          <span><small>To</small><b>${esc(s.route.terminus)}</b></span>
        </div>
        <dl class="stub-facts">
          <div><dt>Boarded</dt><dd>${s.boarded ? esc(s.boarded.text) : '—'}</dd></div>
          <div><dt>Arrived</dt><dd>${s.arrived ? esc(s.arrived.text) : '—'}</dd></div>
          <div><dt>Ride time</dt><dd>${rideOf(s) || '—'}${s.days ? `<small> in ${s.days} ${s.days === 1 ? 'day' : 'days'}</small>` : ''}</dd></div>
        </dl>
        ${rewatch ? `<span class="stub-stamp" title="${rewatch[1]}"><b lang="ja" aria-hidden="true">再</b><span aria-hidden="true">${rewatch[0]}</span><span class="sr-only">${rewatch[1]}</span></span>` : ''}
        <span class="stub-mark" aria-hidden="true"></span>
      </div>
      <div class="stub-tail">
        ${first ? '' : picture}
        <p class="stub-score"><small>Your score</small>${s.score
          ? `<b aria-hidden="true"${s.score.text.length > 4 ? ' class="wide"' : ''}>${esc(s.score.text)}</b>${s.score.out ? `<span aria-hidden="true">${s.score.out}</span>` : ''}<span class="sr-only">${esc(s.score.label)}</span>`
          : '<b class="none" aria-hidden="true">—</b><span>not rated</span>'}</p>
        <button class="stub-share" type="button" data-share="${m.id}" aria-label="${esc(`Share the stub for ${name}`)}">Share</button>
      </div>
    </div></article>`;
}

// The stub as a picture. An 18+ cover stays off the picture while 18+ covers are blurred.
function shareStub(user: Rider, s: NumberedStub | undefined): void {
  if (!s) return;
  const m = s.media, name = title(m), hide = m.isAdult && prefs.blur(), large = m.coverImage?.large;
  void showCard(() => stubCard({
    no: serial(s.no), nth: ordinal(s.no), name, color: tint(m, '#ffd23f'), cover: hide ? null : large && safeUrl(large) ? large : '', adult: !!m.isAdult,
    kind: kindOf(s), origin: s.route.origin, terminus: s.route.terminus, single: s.route.single, stops: s.route.stops ?? undefined,
    boarded: s.boarded?.text, arrived: s.arrived?.text, ride: rideOf(s), days: s.days, score: s.score,
    rewatch: rewatchOf(s)?.[0] ?? null, rider: user.name,
  }), `${name}-stub-${serial(s.no)}.png`);
}

boot().catch(e => fail(page, e));
