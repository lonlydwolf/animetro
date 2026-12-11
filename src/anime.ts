import type { Airing, CharacterEdge, ExternalLink, FuzzyDate, Media, MediaEdge, MediaListCollection, MediaListStatus, MediaRank, MediaTag, MediaTitle, Rider, StreamingEpisode, Studio } from './anilist.js';
import { gql, title, plainText, CARD, prefs, inApp, store } from './api.js';
import { header, $, $maybe, closest, esc, message, qs, FORMAT, STATUS, statusLabel, minutes, countdown, cards, toast, fail, listNote, adultGate, nsfw, safeUrl, safeColor, cover, tint, type CardMedia } from './ui.js';
import { siteLinks, type SiteLink } from './streams.js';
import { chime } from './chime.js';
import { finishOdds, type Past } from './odds.js';
import { finishes } from './fit.js';
import { kitsuId, kitsuRange, rows, epState, episodeTotal, airedCount, PAGE, type EpisodeRow, type EpState, type KitsuEpisode } from './episodes.js';
import { recapMode, recapPanel } from './recap.js';
import { youtubeId } from './trailer.js';
import { memo } from './memo.js';
import { saveChecked, riderList, type Entry, type Item, type SavedEntry } from './backend/library/index.js';
import { notSaved, describeEntry } from './plan.js';
import { jinglesOn, setJingles, onJinglesChange, findThemes, pickSource, withoutOgg, unplayable, lengthTrusted, type CanPlay, type Source, type Theme, type Themes } from './jingles.js';

header();
const id = Number(qs().get('id'));
// Kitsu's id for the show, looked up once per page and shared by the Episodes tab and the recap (a failed lookup retries)
const findKitsu = memo(kitsuId, (m: Pick<Media, 'id' | 'idMal'>) => m.id);
const cap = (s: string | null | undefined) => (s ? s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' ') : '');
const date = (d: FuzzyDate | null | undefined) => (d?.year ? new Date(d.year, (d.month || 1) - 1, d.day || 1).toLocaleDateString(undefined, { year: 'numeric', month: d.month ? 'short' : undefined, day: d.day ? 'numeric' : undefined }) : '');

const Q = `query($id:Int){ Media(id:$id,type:ANIME){
  id idMal title{english romaji native} synonyms format status episodes duration season seasonYear source countryOfOrigin
  startDate{year month day} endDate{year month day} averageScore meanScore popularity favourites genres isAdult
  description bannerImage coverImage{extraLarge color} siteUrl hashtag
  studios(isMain:true){nodes{name}}
  trailer{id site}
  nextAiringEpisode{episode airingAt}
  airingSchedule(notYetAired:true,perPage:25){nodes{episode airingAt}}
  tags{name rank isMediaSpoiler}
  rankings{rank type allTime context year season}
  externalLinks{site url type color icon}
  stats{scoreDistribution{score amount}}
  characters(sort:[ROLE,RELEVANCE],perPage:12){edges{role node{name{full} image{medium}} voiceActors(language:JAPANESE){name{full} image{medium}}}}
  recommendations(perPage:14,sort:RATING_DESC){nodes{rating mediaRecommendation{${CARD}}}}
  relations{edges{relationType(version:2)}}
}}`;

// The show as Q asks for it. AniList sends every list Q selects (empty when there's nothing), so those aren't optional.
interface CastEdge {
  role?: CharacterEdge['role'];
  node: { name: { full?: string | null }; image?: { medium?: string | null } | null };
  voiceActors: { name: { full?: string | null }; image?: { medium?: string | null } | null }[];
}
type Listed = 'nextAiringEpisode' | 'title' | 'genres' | 'tags' | 'studios' | 'airingSchedule' | 'rankings' | 'externalLinks' | 'stats' | 'characters' | 'recommendations' | 'relations';
type AnimeMedia = Omit<Media, Listed> & {
  nextAiringEpisode?: Airing | null;
  title: MediaTitle; genres: string[]; tags: MediaTag[]; studios: { nodes: Studio[] }; airingSchedule: { nodes: Airing[] };
  rankings: MediaRank[]; externalLinks: ExternalLink[]; stats: { scoreDistribution: { score: number; amount: number }[] };
  characters: { edges: CastEdge[] }; recommendations: { nodes: { mediaRecommendation: CardMedia | null }[] };
  relations: { edges: (Pick<MediaEdge, 'relationType'> | null)[] | null } | null;
};
// relations that put a show on a watch-order line
const LINE_RELATIONS: ReadonlySet<string> = new Set(['PREQUEL', 'SEQUEL', 'SIDE_STORY', 'PARENT', 'SPIN_OFF', 'ALTERNATIVE', 'SUMMARY']);
const isStatus = (s: string): s is MediaListStatus => Object.hasOwn(STATUS, s);

let media: AnimeMedia | undefined, entry: Entry | SavedEntry | undefined, user: Rider | null = null;
let listError: unknown; // who you are or your list couldn't be read, so the page is read-only

async function boot(): Promise<void> {
  if (!id) { location.href = 'index.html'; return; }
  const mine = riderList([id]); // needs only the rider and the id, so it runs alongside the media request (never rejects)
  const m = await gql<{ Media: AnimeMedia }>(Q, { id }).then(d => d.Media);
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
            ${m.episodes ? `<span class="tag">${m.episodes} episodes${m.duration ? ` of ${m.duration} min` : ''}</span>` : ''}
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
          ${row('Popularity', m.popularity?.toLocaleString() + ' users')}
          ${row('Favourites', m.favourites?.toLocaleString())}
        </dl>
        ${ranks.length ? `<div>${ranks.map(r => `<div class="rank"><b>#${r.rank}</b><span>${esc(cap(r.context))}${r.season ? ` (${esc(cap(r.season))} ${esc(r.year)})` : r.year ? ` (${esc(r.year)})` : ''}</span></div>`).join('')}</div>` : ''}
        ${dist.length ? `<div><h3>Score spread</h3><p></p>
          <div class="dist">${dist.map(d => `<i style="height:${(d.amount / maxAmt) * 100}%" title="${d.score}: ${d.amount.toLocaleString()} users"></i>`).join('')}</div>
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
  if (hasEps) tab(qs().get('tab') === 'episodes' && qs().get('recap') !== '1' ? 'episodes' : 'overview', false); // a recap link opens Overview
  odds().catch(() => {}); // a nice-to-have: stay quiet if it fails
}

// "Will you finish it?" from your own finished/dropped history. Skipped once you've finished the show.
async function odds(): Promise<void> {
  const m = media;
  if (!m || !user || entry?.status === 'COMPLETED' || entry?.status === 'REPEATING') return;
  const d = await gql<{ MediaListCollection: MediaListCollection<Past & { media: Pick<Media, 'id'> }> }>(`query($u:Int){ MediaListCollection(userId:$u,type:ANIME,status_in:[COMPLETED,REPEATING,DROPPED,PAUSED,CURRENT]){
    lists{ entries{ status updatedAt media{ id episodes format genres status nextAiringEpisode{ episode } } } } } }`, { u: user.id });
  const seen = new Map(d.MediaListCollection.lists.flatMap(l => l.entries).filter(e => e.media.id !== m.id).map(e => [e.media.id, e]));
  const o = finishOdds([...seen.values()], m);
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
  // total = episodes out so far; only a known final count can complete the show
  const total = m.episodes || (m.nextAiringEpisode ? m.nextAiringEpisode.episode - 1 : 0), final = m.episodes || 0;
  el.innerHTML = `
    <select id="status" aria-label="List status">
      <option value="">Add to list…</option>
      ${Object.entries(STATUS).map(([k, v]) => `<option value="${k}"${entry?.status === k ? ' selected' : ''}>${v}</option>`).join('')}
    </select>
    ${entry ? `<span class="stepper">Ep ${entry.progress}${total ? ` / ${total}` : ''}${entry.progress !== undefined && (entry.progress ?? 0) < Math.min(total || Infinity, airedCount(m) ?? Infinity) ? ' <button id="plus" aria-label="Watched one more episode">+1</button>' : ''}</span>` : ''}`;
  $<HTMLSelectElement>('#status').onchange = e => {
    const v = (e.target as HTMLSelectElement).value;
    if (isStatus(v)) void save({ status: v, ...(v === 'COMPLETED' && final ? { progress: final } : {}) });
  };
  // +1 shows for a null episode count (it counts as 0) but not for a missing one, as it always has
  const plus = $maybe<HTMLButtonElement>('#plus'); // only there when the entry has progress to add to
  if (plus) plus.onclick = () => {
    if (!entry) return;
    const progress = (entry.progress ?? 0) + 1;
    void save({ progress, ...(finishes(progress, m) ? { status: 'COMPLETED' as const } : entry.status === 'PLANNING' ? { status: 'CURRENT' as const } : {}) });
  };
}

// One save at a time: the controls are disabled until it lands, so a later click can't be overtaken by an earlier one.
// The controls show your entry as it was when the page loaded (or last saved), and every change is built from that,
// so saveChecked() checks it against AniList first: if the entry changed elsewhere meanwhile (finished on your phone,
// say), nothing is written and the controls show what it is now.
let saving = false;
async function save(change: Item['change']): Promise<void> {
  if (saving) return;
  saving = true;
  document.querySelectorAll<HTMLButtonElement | HTMLSelectElement>('#status, #plus, [data-upto]').forEach(b => (b.disabled = true));
  const r = await saveChecked([{ id, seen: entry, change }]);
  const now = r.saved.get(id);
  if (now) {
    entry = now;
    chime(now.status === 'COMPLETED' && now.progress ? 'done' : 'tick');
    toast(now.status === 'COMPLETED' ? 'Completed. Where to next?' : `Saved: ${statusLabel(now.status)}, ep ${now.progress}`);
  } else if (r.changed.has(id)) {
    entry = r.changed.get(id) || undefined;
    toast(`Your list changed somewhere else: this show is ${describeEntry(entry)} now. Nothing was changed here.`);
  } else toast(notSaved(r));
  saving = false;
  renderListControls();
  recap();
  if (eps.rows) drawEps();
}

// ---- Welcome Back Carriage (recap.js) ---------------------------------------
// Paused shows (or watched ones, if you opted in) open it; otherwise a "Need a recap?" button does. ?recap=1 opens it.
function recap(force = false): void {
  const panel = $maybe('#recap'), offer = $maybe('#recap-offer'), mode = recapMode(entry);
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

// ---- Opening jingles (jingles.js) --------------------------------------------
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
  eps.streams ??= gql<{ Media: { streamingEpisodes: StreamingEpisode[] | null } }>('query($id:Int){Media(id:$id){streamingEpisodes{title thumbnail url site}}}', { id })
    .then(d => d.Media.streamingEpisodes ?? []).catch((): StreamingEpisode[] => []);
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
  const progress = entry?.progress || 0, canMark = user?.canWrite;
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
    void save({ progress, ...(finishes(progress, m) ? { status: 'COMPLETED' as const } : !entry || entry.status === 'PLANNING' ? { status: 'CURRENT' as const } : {}) });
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
