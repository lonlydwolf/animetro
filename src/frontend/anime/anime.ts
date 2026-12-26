import type { CardMedia, ExternalLink, FuzzyDate, Media, MediaListStatus, MediaTag, Rider, StreamingEpisode } from '../../backend/integrations/anilist/types.js';
import { title } from '../../backend/integrations/anilist/media.js';
import { plainText } from './plain-text.js';
import { prefs } from '../shell/prefs.js';
import { inApp } from '../../platform/host.js';
import { store } from '../../platform/storage.js';
import { header } from '../shell/header.js';
import { $, $maybe, closest, qs } from '../shell/dom.js';
import { esc, safeUrl, safeColor } from '../shell/escape.js';
import { FORMAT, STATUS, statusLabel, minutes, countdown, count } from '../shell/labels.js';
import { cards } from '../shell/card-grid.js';
import { nsfw, cover, tint } from '../shell/cards.js';
import { message, toast, fail, listNote } from '../shell/messages.js';
import { adultGate } from '../shell/adult-gate.js';
import { chime } from '../shell/chime.js';
import { kitsuId, kitsuRange, rows, epState, episodeTotal, airedCount, recapMode, PAGE, type EpisodeRow, type EpState, type KitsuEpisode } from '../../backend/episodes/index.js';
import { recapOn, recapPanel } from '../episodes/recap.js';
import { holdFocus, refocus } from '../home/focus.js';
import { memo } from './memo.js';
import { changes, openChanges, saveChecked, setsEntry, watchPending, riderList, nextEpisode, watchedUpTo, chooseStatus, listHistory, finishOdds, type Change, type Entry, type SavedEntry, type Settled } from '../../backend/library/index.js';
import { getAnime, streamingEpisodes, siteLinks, youtubeId, type AnimeMedia, type SiteLink } from '../../backend/anime/index.js';
import { checkEntry, foundOut, mayBe, notSaved, describeEntry, alsoFound, overtaken } from '../library/plan.js';
import { toldHere } from '../library/notice.js';
import { jinglesOn, setJingles, onJinglesChange, findThemes, pickSource, withoutOgg, unplayable, lengthTrusted, type CanPlay, type Source, type Theme, type Themes } from '../../backend/jingles/index.js';

header();
const id = Number(qs().get('id'));
// Kitsu's id for the show, looked up once per page and shared by the Episodes tab and the recap (a failed lookup retries)
const findKitsu = memo(kitsuId, (m: Pick<Media, 'id' | 'idMal'>) => m.id);
const cap = (s: string | null | undefined) => (s ? s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' ') : '');
const date = (d: FuzzyDate | null | undefined) => (d?.year ? new Date(d.year, (d.month || 1) - 1, d.day || 1).toLocaleDateString(undefined, { year: 'numeric', month: d.month ? 'short' : undefined, day: d.day ? 'numeric' : undefined }) : '');

// relations that put a show on a watch-order line
const LINE_RELATIONS: ReadonlySet<string> = new Set(['PREQUEL', 'SEQUEL', 'SIDE_STORY', 'PARENT', 'SPIN_OFF', 'ALTERNATIVE', 'SUMMARY']);
const isStatus = (s: string): s is MediaListStatus => Object.hasOwn(STATUS, s);

let media: AnimeMedia | undefined, entry: Entry | SavedEntry | undefined, user: Rider | null = null;
// What was found out about a change AniList never confirmed, if it wasn't saved as you set it: said beside the controls
// until you change the show again.
let note = '', again = false; // again: two reads disagreed, or a save was held back, so it offers Check list as if the change were still open
let listError: unknown; // who you are or your list couldn't be read, so the page is read-only

async function boot(): Promise<void> {
  if (!id) { location.href = 'index.html'; return; }
  const mine = riderList([id]); // needs only the rider and the id, so it runs alongside the media request (never rejects)
  const m = await getAnime(id);
  media = m;
  if (m.isAdult && !prefs.adult()) {
    $('#page').innerHTML = `<section class="fy-hero"><span class="roundel" style="border-color:var(--marunouchi)">18</span><h1 style="margin-top:16px">This stop is 18+</h1>
      <p class="hint" style="font-size:1rem">AniList marks this title as adult content. Animetro hides 18+ titles unless you turn them on.</p>
      <p style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn" id="gate-open">Show 18+ titles</button><a class="btn ghost" href="search.html">Back to search</a></p></section>`;
    $('#gate-open').onclick = adultGate;
    return;
  }
  ({ user, error: listError } = await mine);
  entry = (await mine).list.get(id);
  document.title = `${title(m)} · Animetro`;
  if (tint(m, '')) document.documentElement.style.setProperty('--cover', tint(m, ''));

  const runtime = (m.episodes || 0) * (m.duration || 0);
  const tags = m.tags.filter(t => (t.rank ?? 0) >= 60);
  const spoilers = tags.filter(t => t.isMediaSpoiler).length;
  const vibes = tags.filter(t => !t.isMediaSpoiler).slice(0, 7);
  const dist = m.stats.scoreDistribution;
  const maxAmt = Math.max(1, ...dist.map(d => d.amount));
  const ranks = m.rankings.filter(r => r.allTime || r.season).slice(0, 4);
  const streams = m.externalLinks.filter(l => l.type === 'STREAMING');
  const recs = m.recommendations.nodes.map(n => n.mediaRecommendation).filter((r): r is CardMedia => !!r && (!r.isAdult || prefs.adult()));
  const epTotal = episodeTotal(m), hasEps = epTotal > 1 || (epTotal === 1 && m.format !== 'MOVIE');
  const yt = youtubeId(m.trailer);
  const hasLine = (m.relations?.edges ?? []).some(e => LINE_RELATIONS.has(e?.relationType ?? ''));

  $('#page').innerHTML = `
    <section class="anime-hero bleed" style="--banner:${safeUrl(m.bannerImage) && !nsfw(m) ? `url(${safeUrl(m.bannerImage)})` : 'none'}">
      <div class="anime-top${nsfw(m)}">
        <img class="cover" src="${cover(m, 'extraLarge')}" alt="">
        <div>
          <h1>${esc(title(m))}</h1>
          <p class="native">${esc([m.title.english && m.title.romaji, m.title.native].filter(Boolean).join('  /  '))}</p>
          <div class="facts">
            ${m.averageScore ? `<span class="tag">${m.averageScore}% score</span>` : ''}
            ${m.isAdult ? '<span class="tag" style="background:var(--marunouchi);color:#fff">18+</span>' : ''}
            <span class="tag">${FORMAT[m.format ?? ''] || esc(cap(m.format))}</span>
            ${m.episodes ? `<span class="tag">${count(m.episodes, 'episode')}${m.duration ? ` of ${m.duration} min` : ''}</span>` : ''}
            ${m.season ? `<span class="tag">${esc(cap(m.season))} ${esc(m.seasonYear)}</span>` : ''}
            <span class="tag">${esc(cap(m.status))}</span>
            ${m.genres.map(g => `<a class="tag" href="explore.html?genres=${encodeURIComponent(g)}" style="text-decoration:none">${esc(g)}</a>`).join('')}
          </div>
          <div class="actions">
            ${hasLine ? `<a class="btn" href="line.html?id=${m.id}">See watch order</a>` : ''}
            <span id="list-ctl"></span>
            <span id="recap-offer"></span>
          </div>
        </div>
      </div>
    </section>

    ${hasEps ? `<div class="tabs" role="tablist" aria-label="Sections">
      <button role="tab" id="tab-overview" aria-controls="panel-overview" data-tab="overview">Overview</button>
      <button role="tab" id="tab-episodes" aria-controls="panel-episodes" data-tab="episodes">Episodes <small>${epTotal}</small></button>
    </div>` : ''}

    <div id="panel-overview" role="tabpanel" aria-labelledby="tab-overview">
    <section class="recap" id="recap" aria-labelledby="recap-h" hidden></section>
    <div class="anime-body">
      <div>
        <section style="margin-top:0">
          <p class="synopsis">${esc(plainText(m.description || 'No synopsis on AniList yet.'))}</p>
        </section>

        ${vibes.length ? `<section><h2>Vibe check</h2><p class="hint">How strongly AniList users say each tag applies.${spoilers ? ` <button class="spoiler-btn" id="spoil">Show ${spoilers} spoiler tag${spoilers > 1 ? 's' : ''}</button>` : ''}</p>
          <div class="vibes" id="vibes">${vibes.map(vibe).join('')}</div></section>` : ''}

        <section class="jingles" id="jingles" aria-labelledby="jingles-h"></section>

        ${yt ? `<section><h2>Trailer</h2><p></p>
          ${inApp // YouTube embeds refuse to play inside apps, so the app shows the thumbnail and opens YouTube
            ? `<a class="trailer trailer-link" href="https://www.youtube.com/watch?v=${yt}" target="_blank" rel="noopener" style="background-image:url(https://i.ytimg.com/vi/${yt}/hqdefault.jpg)"><span>▶ Watch on YouTube</span></a>`
            : `<iframe class="trailer" src="https://www.youtube-nocookie.com/embed/${yt}" title="Trailer" loading="lazy" allowfullscreen></iframe>`}</section>` : ''}

        ${m.characters.edges.length ? `<section><h2>Cast</h2><p class="hint">Characters and their Japanese voice actors.</p>
          <div class="cast">${m.characters.edges.map(e => { const va = e.voiceActors[0]; return `
            <div class="cast-row">
              <div><img src="${safeUrl(e.node.image?.medium)}" alt="" loading="lazy"><span><b>${esc(e.node.name.full)}</b><small>${esc(cap(e.role))}</small></span></div>
              ${va ? `<div><img src="${safeUrl(va.image?.medium)}" alt="" loading="lazy"><span><b>${esc(va.name.full)}</b><small>Voice</small></span></div>` : ''}
            </div>`; }).join('')}</div></section>` : ''}
      </div>

      <aside class="side-box">
        <div id="odds" hidden></div>
        ${m.nextAiringEpisode ? `<div><small class="hint">Episode ${m.nextAiringEpisode.episode} airs in</small>
          <div class="countdown" data-at="${m.nextAiringEpisode.airingAt}">${countdown(m.nextAiringEpisode.airingAt - Date.now() / 1000)}</div></div>` : ''}
        ${watch(m, streams)}
        <dl>
          ${row('Studio', m.studios.nodes.map(s => s.name).join(', '))}
          ${row('Aired', [date(m.startDate), date(m.endDate)].filter(Boolean).join(' to '))}
          ${row('Total runtime', runtime ? minutes(runtime) : '')}
          ${row('Source', cap(m.source))}
          ${row('Popularity', m.popularity == null ? '' : count(m.popularity, 'user'))}
          ${row('Favourites', m.favourites?.toLocaleString())}
        </dl>
        ${ranks.length ? `<div>${ranks.map(r => `<div class="rank"><b>#${r.rank}</b><span>${esc(cap(r.context))}${r.season ? ` (${esc(cap(r.season))} ${esc(r.year)})` : r.year ? ` (${esc(r.year)})` : ''}</span></div>`).join('')}</div>` : ''}
        ${dist.length ? `<div><h3>Score spread</h3><p></p>
          <div class="dist">${dist.map(d => `<i style="height:${(d.amount / maxAmt) * 100}%" title="${d.score}: ${count(d.amount, 'user')}"></i>`).join('')}</div>
          <div class="dist-labels"><span>10</span><span>100</span></div></div>` : ''}
        <a class="btn ghost" href="${safeUrl(m.siteUrl) || `https://anilist.co/anime/${+m.id}`}" target="_blank" rel="noopener">Open on AniList</a>
      </aside>
    </div>

    ${recs.length ? `<section><div class="section-head"><h2>If you like this</h2></div><div id="recs" class="row"></div></section>` : ''}
    </div>
    ${hasEps ? `<div id="panel-episodes" role="tabpanel" aria-labelledby="tab-episodes" hidden></div>` : ''}`;

  if (recs.length) void cards($('#recs'), recs);
  $maybe('#spoil')?.addEventListener('click', e => {
    $('#vibes').innerHTML = tags.slice(0, 14).map(vibe).join('');
    (e.target as Element).remove();
  });
  renderListControls();
  void jingles();
  recap(qs().get('recap') === '1');
  let was = openChanges().get(id)?.id; // it can open or go without being settled here: in another tab, or after its 7 days
  watchPending(() => {
    const now = openChanges().get(id)?.id;
    if (now === was) return;
    was = now;
    if (!saving) redrawEntry();
  });
  if (hasEps) tab(qs().get('tab') === 'episodes' && qs().get('recap') !== '1' ? 'episodes' : 'overview', false); // a recap link opens Overview
  odds().catch(() => {}); // a nice-to-have: stay quiet if it fails
}

// "Will you finish it?" from your own finished/dropped history. Skipped once you've finished the show.
async function odds(): Promise<void> {
  const m = media;
  if (!m || !user || entry?.status === 'COMPLETED' || entry?.status === 'REPEATING') return;
  const o = finishOdds((await listHistory(user.id)).filter(e => e.media.id !== m.id), m);
  if (!o) return;
  const el = $('#odds');
  el.hidden = false;
  el.className = 'odds-box';
  el.style.setProperty('--p', String(o.pct));
  el.innerHTML = `
    <h3>Will you finish it?</h3>
    <div class="odds-meter"><b>${o.pct}%</b><span>chance you'll ride this to the end</span></div>
    <div class="bar"><i style="width:${o.pct}%"></i></div>
    <p class="hint" style="margin:0">${o.reasons.length ? o.reasons.map(esc).join('. ') + '.' : 'About your usual.'} You finish ${o.base}% of what you start (from ${o.from} titles).</p>`;
}

// Official links from AniList first, then the free sites everythingmoe ranks (hentai sites for 18+ titles).
function watch(m: AnimeMedia, streams: ExternalLink[]): string {
  const sites = siteLinks(m), SHOW = 6;
  const tip: Record<SiteLink['kind'], (s: SiteLink) => string> = { direct: s => `Opens ${s.host} on this show`, search: s => `Search ${s.host} for “${s.q}”`, home: s => `Opens ${s.host} and copies “${s.q}” for its search box` };
  const site = (s: SiteLink) => `<a class="site" href="${esc(s.href)}" target="_blank" rel="noopener noreferrer"${s.kind === 'home' ? ` data-copy="${esc(s.q)}"` : ''} title="${esc(tip[s.kind](s))}">
      <img src="${esc(s.icon)}" alt="" loading="lazy">
      <span><b>${esc(s.name)}</b><small>${s.kind === 'direct' ? 'Opens this show' : s.kind === 'home' ? 'Copy & open' : esc(s.tags || 'Search')}</small></span></a>`;
  return `<div>
    <h3>Where to watch</h3>
    ${streams.length ? `<p class="hint">Official, from AniList. Availability depends on your region.</p><div class="stream">${streams.map(l => `
      <a href="${safeUrl(l.url) || '#'}" target="_blank" rel="noopener" style="--c:${safeColor(l.color)}">${safeUrl(l.icon) ? `<img src="${safeUrl(l.icon)}" alt="">` : ''}${esc(l.site)}</a>`).join('')}</div>` : ''}
    <p class="hint" style="margin:${streams.length ? '16px' : '6px'} 0 8px">${m.isAdult ? 'Hentai streaming' : 'Free streaming sites'}, ranked by <a href="https://everythingmoe.com/" target="_blank" rel="noopener">everythingmoe</a>. Most links search for “${esc(sites[0]?.q)}”.</p>
    <div class="sites">${sites.slice(0, SHOW).map(site).join('')}</div>
    ${sites.length > SHOW ? `<details class="more-sites"><summary>${sites.length - SHOW} more sites</summary><div class="sites">${sites.slice(SHOW).map(site).join('')}</div></details>` : ''}
    <p class="hint" style="margin:10px 0 0">Unlicensed and ad-supported. Whether they're legal depends on where you live.</p>
  </div>`;
}

function vibe(t: MediaTag): string {
  return `<div class="vibe"><span>${esc(t.name)}${t.isMediaSpoiler ? ' (spoiler)' : ''}</span><div class="bar" style="--c:var(--line)"><i style="width:${t.rank}%"></i></div><span>${t.rank}</span></div>`;
}
function row(k: string, v: string | undefined): string { return v && !v.startsWith('undefined') ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : ''; }

function renderListControls(): void {
  const el = $('#list-ctl'), m = media;
  if (!m) return; // drawn once the show has loaded
  if (listError) { el.innerHTML = listNote(listError); return; }
  if (!user) { el.innerHTML = '<a class="btn ghost" href="pass.html">Connect AniList to track</a>'; return; }
  if (!user.canWrite) { el.innerHTML = entry ? `<span class="tag s-${esc(entry.status)}">${statusLabel(entry.status)}, ep ${entry.progress}</span>` : ''; return; }
  // total = episodes out so far, for the stepper; only a known final count completes the show (backend/library)
  const total = m.episodes || (m.nextAiringEpisode ? m.nextAiringEpisode.episode - 1 : 0);
  // a change AniList never confirmed: what your list has isn't known, so there's Check list and nothing to change yet
  const unsure = openChanges().get(id), ask = unsure || again, off = ask || saving ? ' disabled' : '';
  el.innerHTML = `
    <select id="status" aria-label="List status"${off}>
      <option value="">Add to list…</option>
      ${Object.entries(STATUS).map(([k, v]) => `<option value="${k}"${entry?.status === k ? ' selected' : ''}>${v}</option>`).join('')}
    </select>
    ${entry ? `<span class="stepper">Ep ${entry.progress}${total ? ` / ${total}` : ''}${entry.progress !== undefined && (entry.progress ?? 0) < Math.min(total || Infinity, airedCount(m) ?? Infinity) && !ask ? ` <button id="plus" aria-label="Watched one more episode"${off}>+1</button>` : ''}</span>` : ''}
    ${ask ? `<span class="unsure">${esc(unsure ? mayBe(unsure.sent) : note)} <button class="tag" id="check"${saving ? ' disabled' : ''}>↻ Check list</button></span>` : note ? `<span class="unsure">${esc(note)}</span>` : ''}`;
  const check = $maybe<HTMLButtonElement>('#check');
  if (check) check.onclick = () => void recheck();
  $<HTMLSelectElement>('#status').onchange = e => {
    const v = (e.target as HTMLSelectElement).value;
    if (isStatus(v)) void save(chooseStatus(v, m));
  };
  // +1 shows for a null episode count (it counts as 0) but not for a missing one, as it always has
  const plus = $maybe<HTMLButtonElement>('#plus'); // only there when the entry has progress to add to
  if (plus) plus.onclick = () => {
    const change = entry && nextEpisode(entry, m);
    if (change) void save(change); // null past the final episode, where +1 isn't shown
  };
}

// One save at a time: the controls are disabled until it lands, so a later click can't be overtaken by an earlier one.
// The controls show your entry as it was when the page loaded (or last saved), and every change is built from that,
// so saveChecked() checks it against AniList first: if the entry changed elsewhere meanwhile (finished on your phone,
// say), nothing is written and the controls show what it is now.
let saving = false;
let late: Settled | undefined; // found out about meanwhile by another read: used if this page's own didn't find out
async function save(change: Change): Promise<void> {
  if (saving) return;
  saving = true;
  late = undefined;
  note = '';
  const back = lockControls(document.activeElement);
  const r = await saveChecked([{ id, seen: entry, change }]);
  const now = r.saved.get(id);
  if (now) {
    entry = now;
    chime(now.status === 'COMPLETED' && now.progress ? 'done' : 'tick');
    toast(now.status === 'COMPLETED' ? 'Completed. Where to next?' : `Saved: ${statusLabel(now.status)}, ep ${now.progress}`);
  } else if (r.changed.has(id)) {
    entry = r.changed.get(id) || undefined;
    toast(`Your list changed somewhere else: this show is ${describeEntry(entry)} now. Nothing was changed here.`);
  } else if (r.held.length) { // another tab changed or checked it meanwhile
    note = overtaken(late, entry);
    again = true;
    toast(note);
  } else {
    if (late) hear(late);
    toast([late && foundOut(late), notSaved(r, change)].filter(Boolean).join(' '));
  }
  saving = false;
  redrawEntry();
  if (r.unconfirmed.length || again) back(); // the control you used is off now: go to Check list, not to the top of the page
}
// The controls go off while a save or a check is on its way. Returns what puts focus back on them after the redraw, if
// it was on `from` and you haven't moved it since.
const CONTROLS = '#status, #plus, #check, [data-upto]';
function lockControls(from: Element | null): () => void {
  const hold = from?.matches(CONTROLS) ? holdFocus(document, $('#page'), from) : null;
  document.querySelectorAll<HTMLButtonElement | HTMLSelectElement>(CONTROLS).forEach(b => (b.disabled = true));
  return () => refocus(document, hold?.settle(() => null, ['#check', '#status']) ?? []);
}
function redrawEntry(): void {
  // a redraw you didn't ask for keeps keyboard focus: on the same control, or the list's own if that one is gone
  const f = document.activeElement, n = f?.getAttribute('data-upto'), key = f?.matches(CONTROLS) ? (f.id ? `#${f.id}` : `[data-upto="${n}"]`) : null;
  renderListControls();
  recap();
  if (eps.rows) drawEps();
  if (key && !f?.isConnected) refocus(document, [`${key}:enabled`, '#check:enabled', '#status:enabled']);
}
// Check list: one fresh read of the show, which sends nothing (checkEntry()); the controls show what it found.
async function recheck(): Promise<void> {
  if (saving) return;
  saving = true;
  late = undefined;
  const back = lockControls(document.activeElement);
  const r = await checkEntry(id, () => late);
  if (r.entry !== undefined) { entry = r.entry ?? undefined; note = ''; again = false; }
  if (r.again) { note = r.said; again = true; } else if (r.settled && r.settled.outcome !== 'saved') note = r.said;
  toast(r.said);
  saving = false;
  redrawEntry();
  back();
}
// A fresh read found out about the change somewhere else: the one automatic check, here or in another tab.
changes.on({ settled: s => {
  if (s.change.media !== id || s.change.rider !== user?.id || !setsEntry(s.change) || listError) return; // no controls to say it by
  toldHere(s);
  if (saving) { late = s; return; } // the save or check on its way says what there is, if it finds out
  if (again) note = alsoFound(s); // which check saw the list last isn't known: only this page's next one can tell
  else { hear(s); toast(foundOut(s)); }
  redrawEntry();
} });
function hear(s: Settled): void {
  entry = s.now ? { ...entry, mediaId: id, updatedAt: entry?.updatedAt ?? null, status: s.now.status ?? null, progress: s.now.progress ?? 0 } : undefined;
  note = s.outcome === 'saved' ? '' : foundOut(s);
  again = false;
}

// ---- Welcome Back Carriage (frontend/episodes/recap.ts) ---------------------------------------
// Paused shows (or watched ones, if you opted in) open it; otherwise a "Need a recap?" button does. ?recap=1 opens it.
function recap(force = false): void {
  const panel = $maybe('#recap'), offer = $maybe('#recap-offer'), mode = recapMode(entry, recapOn());
  if (!panel || !offer) return;
  const open = mode && (mode === 'open' || force || !panel.hidden);
  offer.innerHTML = mode === 'offer' && !open ? '<button class="btn ghost" id="recap-btn">Need a recap?</button>' : '';
  if (!open || !media || !entry) { panel.hidden = true; return; } // a mode means there's an entry
  void recapPanel(panel, media, entry, { kitsuId: findKitsu });
  if (force) panel.scrollIntoView({ block: 'start' });
}
document.addEventListener('click', e => {
  if (!closest(e, '#recap-btn')) return;
  if ($maybe('#tab-overview')) tab('overview');
  recap(true);
  $maybe('#recap-h')?.focus();
});

// ---- Opening jingles (backend/jingles) --------------------------------------------
// The show's openings and endings from AnimeThemes. While Opening jingles is off the panel only says what turning it
// on does: nothing is asked of AnimeThemes and no audio element exists. One <audio> for the page, so only one theme
// plays at a time. It plays Ogg where the browser can, else the WebM video's sound (pickSource).
const jg: { gen: number; themes: Theme[]; audio: HTMLAudioElement | null; key: string; kind: Source['kind'] | '' } = { gen: 0, themes: [], audio: null, key: '', kind: '' };
const ICON = {
  play: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l10.6-6.8a.8.8 0 0 0 0-1.4L9.2 4.5A.8.8 0 0 0 8 5.2z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="6" y="4.5" width="4.2" height="15" rx="1.2" fill="currentColor"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.2" fill="currentColor"/></svg>',
};
const canPlay: CanPlay = t => (jg.audio || document.createElement('audio')).canPlayType(t);
const mmss = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '-:--');
const playing = () => jg.themes.find(t => t.key === jg.key);
const quizLink = '<a class="jingle-quiz" href="quiz.html">Name that opening <span aria-hidden="true">→</span></a>';
const jinglesHead = `<div class="section-head"><h2 id="jingles-h">Themes</h2>${quizLink}</div>`;

async function jingles(): Promise<void> {
  const el = $maybe('#jingles');
  if (!el) return;
  const gen = ++jg.gen;
  if (!jinglesOn()) {
    stopJingle();
    jg.themes = [];
    el.className = 'jingles off';
    el.innerHTML = `<div class="jingle-offer">
      <span class="jingle-note" aria-hidden="true">♪</span>
      <div><h2 id="jingles-h">Opening jingles</h2>
        <p class="hint">Play this show's openings and endings right here, and name that opening from your own list. Turning it on asks <a href="https://animethemes.moe" target="_blank" rel="noopener">AnimeThemes</a> (free, fan-run) for the themes of each show you open, and plays the music from its servers. While it's off, Animetro sends nothing to AnimeThemes.</p>
        <p class="jingle-actions"><button class="btn" data-jingles="on">Turn on opening jingles</button>${quizLink}</p></div></div>`;
    return;
  }
  el.className = 'jingles';
  el.innerHTML = `${jinglesHead}<p class="hint" aria-live="polite">Asking AnimeThemes for this show's themes…</p>`;
  let found: Themes | null;
  try { found = await findThemes(id); } catch (e) {
    if (gen !== jg.gen) return;
    el.innerHTML = `${jinglesHead}<p class="hint">${esc(message(e))} <button class="spoiler-btn" data-jingles="retry">Try again</button></p>${jinglesFoot('')}`;
    return;
  }
  if (gen !== jg.gen) return;
  jg.themes = found?.themes || [];
  const siteUrl = found?.siteUrl || '', site = /^https:\/\/animethemes\.moe\/anime\/[\w-]+$/.test(siteUrl) ? siteUrl : '';
  if (!jg.themes.length) {
    el.innerHTML = `${jinglesHead}<p class="hint">No themes found on AnimeThemes for this show.</p>${jinglesFoot(site)}`;
    return;
  }
  el.innerHTML = `${jinglesHead}
    <ol class="jingle-list">${jg.themes.map(t => {
      const can = !!pickSource(t, canPlay), name = t.song || 'Untitled';
      const eps = t.episodes ? (/^\d+$/.test(t.episodes) ? `Episode ${t.episodes}` : `Episodes ${t.episodes}`) : '';
      return `<li class="jingle j-${esc(t.type)}" data-key="${esc(t.key)}">
        <button class="jingle-play" data-play="${esc(t.key)}"${can ? '' : ' disabled title="This browser can\'t play AnimeThemes\' files"'} aria-label="Play ${esc(t.label)}, ${esc(name)}">${ICON.play}</button>
        <div class="jingle-main">
          <div class="jingle-name"><span class="jingle-tag">${esc(t.label)}</span>${t.group ? `<span class="tag">${esc(t.group)}</span>` : ''}<b>${esc(name)}</b></div>
          <small>${esc([t.artists.join(', '), eps].filter(Boolean).join(' · ') || ' ')}</small>
          <div class="jingle-track" hidden><input type="range" class="jingle-seek" min="0" max="0" step="0.1" value="0" aria-label="Position in ${esc(t.label)}"><span class="jingle-time">0:00</span></div>
        </div>
        <span class="jingle-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
      </li>`;
    }).join('')}</ol>
    ${jinglesFoot(site)}`;
  paintJingles();
}
const jinglesFoot = (site: string) => `<p class="hint jingle-credit">Themes and music from ${site ? `<a href="${esc(site)}" target="_blank" rel="noopener">this show on AnimeThemes</a>` : '<a href="https://animethemes.moe" target="_blank" rel="noopener">AnimeThemes</a>'}. <button class="spoiler-btn" data-jingles="off">Turn off opening jingles</button></p>`;

// Buttons, playing row and its track follow the audio element, so they're painted from it rather than re-rendered.
function paintJingles(): void {
  const a = jg.audio, on = !!a && !a.paused && !a.ended;
  document.querySelectorAll<HTMLElement>('.jingle').forEach(li => {
    const t = jg.themes.find(x => x.key === li.dataset['key']), active = li.dataset['key'] === jg.key, b = $('.jingle-play', li);
    if (!t) return; // every row is drawn from jg.themes
    li.classList.toggle('active', active);
    li.classList.toggle('playing', active && on);
    b.innerHTML = active && on ? ICON.pause : ICON.play;
    b.setAttribute('aria-label', `${active && on ? 'Pause' : 'Play'} ${t.label}, ${t.song || 'Untitled'}`);
    b.setAttribute('aria-pressed', String(active && on));
    $('.jingle-track', li).hidden = !active;
  });
  timeJingle();
}
// Where the length can't be trusted (an Ogg file in WebKit: the Mac app, Safari), only the time played so far shows:
// no seek bar and no total, rather than a bar the song ends halfway along.
function timeJingle(): void {
  const a = jg.audio, li = jg.key ? document.querySelector(`.jingle.active`) : null;
  if (!a || !li) return;
  const seek = $<HTMLInputElement>('.jingle-seek', li), sure = lengthTrusted(jg.kind || null, navigator.userAgent);
  seek.hidden = !sure;
  if (sure && Number.isFinite(a.duration)) seek.max = String(a.duration);
  if (sure && !seek.matches(':active')) seek.value = String(a.currentTime);
  $('.jingle-time', li).textContent = sure ? `${mmss(a.currentTime)} / ${mmss(a.duration)}` : mmss(a.currentTime);
}

function audioEl(): HTMLAudioElement {
  if (jg.audio) return jg.audio;
  const a = document.createElement('audio');
  jg.audio = a;
  a.id = 'jingle-audio';
  a.preload = 'auto';
  ['play', 'pause', 'playing', 'ended', 'emptied'].forEach(ev => a.addEventListener(ev, paintJingles));
  ['timeupdate', 'loadedmetadata', 'durationchange'].forEach(ev => a.addEventListener(ev, timeJingle));
  a.addEventListener('error', () => {
    const t = playing();
    if (!t || !a.getAttribute('src')) return;
    if (!jinglesOn()) { void jingles(); return; } // switched off in another tab meanwhile: nothing more is loaded
    // canPlayType said yes but the Ogg file can't be played here after all: try the video's sound once. A failed
    // download is only reported: the 40-60 MB video wouldn't come through any better.
    const next = jg.kind === 'ogg' && unplayable(a.error) && pickSource(t, withoutOgg(canPlay));
    if (next) { jg.kind = next.kind; a.dataset['kind'] = next.kind; a.src = next.src; a.play().catch(playFailed); return; }
    toast(`Couldn't play ${t.label}. AnimeThemes may be busy; try again in a moment.`);
    stopJingle();
  });
  document.body.append(a); // no controls, so it's invisible; the rows are its controls
  return a;
}
// play() refusals the error event doesn't cover: autoplay rules, mostly
function playFailed(e: unknown): void {
  const name = (e as { name?: string } | null)?.name;
  if (name === 'AbortError' || name === 'NotSupportedError') return; // a newer src, or the error event handles it
  toast("The browser didn't let the theme play. Press play again.");
}
function playJingle(key: string | undefined): void {
  if (!jinglesOn()) { void jingles(); return; } // switched off in another tab: stop and show the offer instead of loading anything
  const t = jg.themes.find(x => x.key === key);
  if (!t) return;
  const a = audioEl();
  if (jg.key === key && a.getAttribute('src')) {
    if (a.paused || a.ended) a.play().catch(playFailed); else a.pause();
    return;
  }
  const s = pickSource(t, canPlay);
  if (!s) { toast("This browser can't play AnimeThemes' files."); return; }
  jg.key = t.key;
  jg.kind = s.kind;
  a.dataset['kind'] = s.kind;
  a.src = s.src;
  a.play().catch(playFailed);
  paintJingles();
}
function stopJingle(): void {
  const a = jg.audio;
  jg.key = '';
  if (!a) return;
  a.pause();
  a.removeAttribute('src');
  a.load(); // stops the download too
}

document.addEventListener('click', e => {
  const p = closest(e, '[data-play]');
  if (p) { playJingle(p.dataset['play']); return; }
  const j = closest(e, '[data-jingles]');
  if (!j) return;
  if (j.dataset['jingles'] === 'on') { setJingles(true); toast('Opening jingles on. Press play on any theme.'); }
  if (j.dataset['jingles'] === 'off') { setJingles(false); toast('Opening jingles off. Nothing more is asked of AnimeThemes.'); }
  void jingles().then(() => $maybe('#jingles [data-play], #jingles [data-jingles]')?.focus());
});
document.addEventListener('input', e => {
  const seek = e.target as HTMLInputElement;
  if (!seek.matches('.jingle-seek') || !jg.audio) return;
  if (!jinglesOn()) { void jingles(); return; } // seeking can load more of the file
  jg.audio.currentTime = Number(seek.value);
  timeJingle();
});

// Switched in another tab: off stops the theme and shows the offer; on lists the themes here too.
onJinglesChange(() => { if (media) void jingles(); });

// ---- Episodes tab ------------------------------------------------------------
// The Episodes tab: the view, the range shown (rows), Kitsu's id for the show (undefined until looked up, null if
// Kitsu doesn't have it), AniList's streaming links (asked once), and gen, so an older range can't draw over a newer.
const eps: {
  view: 'list' | 'icons'; from: number; gen: number; rows: EpisodeRow[] | null; kid: string | null | undefined;
  streams: Promise<StreamingEpisode[]> | null; total: number; note: string;
} = { view: store.get('animetro.epView') === 'icons' ? 'icons' : 'list', from: 0, gen: 0, rows: null, kid: undefined, streams: null, total: 0, note: '' };

function tab(name: string, remember = true): void {
  document.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => {
    const on = b.dataset['tab'] === name;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
    $(`#panel-${b.dataset['tab']}`).hidden = !on;
  });
  if (remember) { const p = qs(); if (name === 'episodes') p.set('tab', name); else p.delete('tab'); history.replaceState(null, '', `?${p}`); }
  if (name === 'episodes' && !eps.gen && media) {
    // open on the range with your next episode, but never past the last range (100 of 100 watched opens 1–100)
    const last = Math.max(0, Math.ceil(episodeTotal(media) / PAGE) - 1);
    void loadEps(Math.min(Math.floor((entry?.progress || 0) / PAGE), last) * PAGE);
  }
}

async function loadEps(from: number): Promise<void> {
  const m = media;
  if (!m) return; // the tab only exists once the show has loaded
  const gen = ++eps.gen; // a newer range request makes this one stale
  const panel = $('#panel-episodes');
  if (!eps.rows) panel.innerHTML = '<div class="loading"><div class="train" aria-hidden="true"><i></i><i></i><i></i></div><p>Fetching episodes…</p></div>';
  else $maybe('#eps')?.setAttribute('aria-busy', 'true');
  // AniList's streaming links don't depend on Kitsu, so ask for them first and let both run at once (asked once per page)
  eps.streams ??= streamingEpisodes(id).catch((): StreamingEpisode[] => []);
  let kitsu: KitsuEpisode[] = [], count = 0, note: string;
  try {
    if (eps.kid === undefined) eps.kid = await findKitsu(m);
    if (eps.kid) ({ eps: kitsu, count } = await kitsuRange(eps.kid, from, episodeTotal(m) - from));
    note = eps.kid ? 'Titles, pictures and summaries from <a href="https://kitsu.app" target="_blank" rel="noopener">Kitsu</a>.' : "Kitsu doesn't have this show, so only numbers and dates are shown.";
  } catch { note = "Couldn't reach Kitsu for titles and pictures. Try again later."; }
  const streams = await eps.streams;
  if (gen !== eps.gen) return;
  eps.note = note;
  eps.from = from;
  eps.total = Math.max(eps.total, episodeTotal(m, count));
  const all = rows({ total: eps.total, kitsu, streams, schedule: m.airingSchedule.nodes, aired: airedCount(m) });
  eps.rows = all.slice(from, from + PAGE);
  drawEps();
}

type Row = EpisodeRow & { state: EpState };
function drawEps(): void {
  const m = media, shown = eps.rows;
  if (!m || !shown) return; // drawn once a range has loaded
  const progress = entry?.progress || 0, canMark = user?.canWrite && !again && !openChanges().has(id);
  const list = shown.map((r): Row => ({ ...r, state: epState(r, progress) }));
  const when = ({ state, at, unknown }: Row) => (state === 'upcoming' ? (at !== null && at > Date.now() ? `airs in <span data-at="${at / 1000}">${countdown(at / 1000 - Date.now() / 1000)}</span>` : unknown ? 'air date unknown' : 'not aired yet')
    : at ? new Date(at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '');
  // AniList's link to the episode, over https, if it's a link we'd open
  const watchUrl = (r: Row) => safeUrl(r.watch?.url?.replace(/^http:/, 'https:'));
  const badge = (r: Row) => (r.state === 'watched' ? '<span class="tag s-COMPLETED">✓ Watched</span>' : r.state === 'next' ? '<span class="tag next-up">Next up</span>' : r.state === 'upcoming' ? '<span class="tag soon">Upcoming</span>' : '');
  const mark = (r: Row) => (canMark && r.n > progress && !r.upcoming ? `<button class="tag add" data-upto="${r.n}" title="Set your progress to episode ${r.n}">Watched up to here</button>` : '');
  const name = (r: Row) => esc(r.title || `Episode ${r.n}`);
  const ranges = eps.total > PAGE ? Array.from({ length: Math.ceil(eps.total / PAGE) }, (_, i) => i * PAGE) : [];
  const blur = nsfw(m), aired = m.nextAiringEpisode ? m.nextAiringEpisode.episode - 1 : eps.total;

  $('#panel-episodes').innerHTML = `
    <div class="eps-tools">
      <div class="seg" role="group" aria-label="View as">
        <button data-epview="list" aria-pressed="${eps.view === 'list'}">List</button>
        <button data-epview="icons" aria-pressed="${eps.view === 'icons'}">Icons</button>
      </div>
      ${ranges.length ? `<div class="chips" role="radiogroup" aria-label="Episodes">${ranges.map(f =>
        `<label><input type="radio" name="eprange" value="${f}"${f === eps.from ? ' checked' : ''}><span>${f + 1}–${Math.min(f + PAGE, eps.total)}</span></label>`).join('')}</div>` : ''}
      <p class="hint" style="margin:0">${progress ? (progress >= aired ? "You're caught up. " : `You've watched ${progress} of ${aired}. `) : ''}${eps.note}</p>
    </div>
    ${eps.view === 'list'
      ? `<ol class="eps-list" id="eps" start="${eps.from + 1}">${list.map(r => `
        <li class="ep ${r.state}" id="ep-${r.n}">
          <span class="ep-n">${r.n}</span>
          <div class="ep-main">
            <b>${name(r)}</b>
            <small>${[r.native && esc(r.native), when(r), r.length && `${r.length} min`].filter(Boolean).join(' · ')}</small>
            ${r.summary ? `<details><summary>Summary</summary><p>${esc(r.summary)}</p></details>` : ''}
          </div>
          <div class="ep-side">${badge(r)}${watchUrl(r) ? `<a class="tag" href="${watchUrl(r)}" target="_blank" rel="noopener">${esc(r.watch?.site)} ↗</a>` : ''}${mark(r)}</div>
        </li>`).join('')}</ol>`
      : `<ol class="eps-grid" id="eps">${list.map(r => `
        <li class="ep-card ${r.state}" id="ep-${r.n}">
          <div class="ep-thumb${blur}">${safeUrl(r.thumb) ? `<img src="${safeUrl(r.thumb)}" alt="" loading="lazy">` : `<span class="ep-none">${r.n}</span>`}
            <span class="ep-n">EP ${r.n}</span>${r.state === 'watched' ? '<span class="ep-check" aria-label="Watched">✓</span>' : ''}</div>
          <b title="${name(r)}">${name(r)}</b>
          <small>${[when(r), r.length && `${r.length} min`].filter(Boolean).join(' · ') || '&nbsp;'}</small>
          <div class="ep-side">${badge(r)}${mark(r)}</div>
        </li>`).join('')}</ol>`}`;
}

document.addEventListener('click', e => {
  const t = closest(e, '[data-tab]');
  if (t) { tab(t.dataset['tab'] ?? ''); return; }
  const v = closest(e, '[data-epview]');
  if (v) { eps.view = v.dataset['epview'] === 'icons' ? 'icons' : 'list'; store.set('animetro.epView', eps.view); drawEps(); return; }
  const up = closest(e, '[data-upto]'), m = media;
  if (up && m) {
    const progress = Number(up.dataset['upto']);
    if (progress > (airedCount(m) ?? Infinity) || eps.rows?.find(r => r.n === progress)?.upcoming) { toast("That episode hasn't aired yet."); return; }
    void save(watchedUpTo(entry, m, progress));
  }
});
document.addEventListener('change', e => { const r = e.target as HTMLInputElement; if (r.name === 'eprange') void loadEps(Number(r.value)); });
// arrow keys move between the two tabs
document.addEventListener('keydown', e => {
  const target = e.target as Partial<Element> | null; // the document itself when nothing has focus
  const t = target?.closest?.<HTMLElement>('[data-tab]');
  if (!t || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const next = t.dataset['tab'] === 'overview' ? 'episodes' : 'overview';
  tab(next); $(`#tab-${next}`).focus();
});

// Sites without a search URL: copy the title as the link opens, so it's ready to paste.
document.addEventListener('click', e => {
  const a = closest(e, '[data-copy]'), text = a?.dataset['copy'];
  // navigator.clipboard is missing outside secure contexts
  if (a && text !== undefined) void navigator.clipboard?.writeText(text).then(() => toast(`Copied “${text}”. Paste it in ${$('b', a).textContent}'s search.`), () => {});
});
setInterval(() => document.querySelectorAll<HTMLElement>('[data-at]').forEach(el => (el.textContent = countdown(Number(el.dataset['at']) - Date.now() / 1000))), 1000);
boot().catch((e: unknown) => fail($('#page'), e));
