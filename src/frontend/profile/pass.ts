import type { MediaList, Rider } from '../../backend/integrations/anilist/types.js';
import { me, identity, clientId, setClientId, loginUrl, useUsername, logout, builtInLogin, loginRejected } from '../../backend/account/index.js';
import { title } from '../../backend/integrations/anilist/media.js';
import { prefs } from '../shell/prefs.js';
import { header } from '../shell/header.js';
import { textOnly } from '../brand/kodama.js';
import { $, $maybe, closest } from '../shell/dom.js';
import { esc, safeUrl, safeColor } from '../shell/escape.js';
import { cover, tint, nsfw } from '../shell/cards.js';
import { count, plural } from '../shell/labels.js';
import { message, toast } from '../shell/messages.js';
import { getProfile, pickPlanned, TIERS, type Current, type Ride } from '../../backend/profile/index.js';
import { BACKUP_SYNC, syncOn, simklConnected, simklStored } from '../../backend/sync/index.js';
import { chime } from '../shell/chime.js';
import { passCard, showCard } from '../sharing/share.js';
import { picker } from '../shell/themes.js';
import { kodamaPicker } from '../brand/picker.js';
import { lock } from './lock.js';
import { saveChecked, nextEpisode, changes, openChanges, setsEntry, watchPending, type Fields, type Settled } from '../../backend/library/index.js';
import { scoreText } from '../../backend/history/index.js';
import { checkEntry, describeEntry, mayBe, notSaved, alsoFound, overtaken } from '../library/plan.js';
import { holdFocus, refocus } from '../home/focus.js';
import { pendingSection } from './pending.js';

header();
const page = $('#page');

const PROFILE: Readonly<Partial<Record<string, string>>> = { blue: '#3db4f2', purple: '#c063ff', pink: '#fc9dd6', orange: '#ef881a', red: '#e13333', green: '#4cca51', gray: '#677b94' };
const GENRE_COLOR: Readonly<Partial<Record<string, string>>> = {
  Action: 'ginza', Adventure: 'namboku', Comedy: 'yurakucho', Drama: 'marunouchi', Fantasy: 'hanzomon', Romance: 'marunouchi',
  'Slice of Life': 'tozai', 'Sci-Fi': 'tozai', Mystery: 'fukutoshin', Psychological: 'chiyoda', Sports: 'hibiya', Supernatural: 'hanzomon',
};
const PERSONA: Readonly<Partial<Record<string, readonly [name: string, blurb: string]>>> = {
  Action: ['The Express Rider', 'You want momentum. Every episode should end mid-punch, and filler is a delay on the line.'],
  Adventure: ['The Explorer', 'You ride to the end of the line just to see what is there. Maps, journeys, found families.'],
  Comedy: ['The Night-Bus Comedian', 'You judge a show by how often it makes you snort. Plot is optional, timing is not.'],
  Drama: ['The Window-Seat Crier', 'You stare out the window and feel everything. A good show leaves you a little wrecked.'],
  Fantasy: ['The Otherworld Commuter', 'Your daily commute goes through a magic portal. Swords, spells and world-building, please.'],
  Romance: ['The Platform Confessor', 'Missed trains, almost-confessions, two people under one umbrella. You live for the slow burn.'],
  'Slice of Life': ['The Local-Train Lounger', 'No rush. You take the stopping service and enjoy every quiet station along the way.'],
  'Sci-Fi': ['The Maglev Futurist', 'Mechs, space, time travel. You like your stories running on next-century rails.'],
  Mystery: ['The Detective in Car 4', 'Someone on this train is lying and you will figure out who before the final episode.'],
  Psychological: ['The Tunnel Philosopher', 'You like shows that go dark for a while and come out asking questions.'],
  Sports: ['The Rush-Hour Sprinter', 'Training arcs, rival schools, the last-second goal. You cry at tournament finals.'],
  Supernatural: ['The Ghost-Station Regular', 'Spirits, curses, yokai. Your favorite stops are not on the official map.'],
  Mecha: ['The Rolling-Stock Engineer', 'Giant robots are just trains with arms, and you know every part number.'],
  Horror: ['The Midnight Line Survivor', 'You take the last train on purpose and you never look at the empty carriage behind you.'],
  Thriller: ['The Emergency-Brake Puller', 'High stakes, ticking clocks, nobody is safe. You watch with your hand on the brake.'],
  Music: ['The Busker on Platform 2', 'Idols, bands, orchestras. You judge a show by its OP and stay for the concert episode.'],
  'Mahou Shoujo': ['The Magical Pass Holder', 'Transformation sequences are non-negotiable. And yes, you know how dark the genre gets.'],
};

async function boot(): Promise<void> {
  const r = await getProfile(); // rejects when offline or AniList is down: stuck() below
  if (r.kind === 'signed-out') { connect(); return; }
  if (r.kind === 'unknown-user') {
    // the saved username is gone (renamed or deleted): forget it and offer a fresh start
    logout();
    toast(`${r.message} Connect again below.`);
    connect();
    return;
  }
  const { rider: user, since, stats: s, planned, scoreFormat, rank, current } = r.profile;
  const genres = s.genres.slice(0, 6);
  const top = genres[0]?.genre;
  const [persona, blurb] = (top && PERSONA[top]) || ['The Commuter', 'Keep riding and your anime personality will show up here.'];
  const profileColor = user.options?.profileColor;
  const pc = safeColor((profileColor && PROFILE[profileColor]) || profileColor, '#3db4f2'); // custom colors are hex
  const totalG = genres.reduce((a, g) => a + g.count, 0) || 1;

  page.innerHTML = `
    <div class="pass-grid">
      <div class="ic${safeUrl(user.bannerImage) ? ' has-banner' : ''}" style="--pc:${pc}${safeUrl(user.bannerImage) ? `;--banner:url(${safeUrl(user.bannerImage)})` : ''}">
        <div class="ic-top"><span>Animetro pass</span><span class="ic-tier" style="--tc:${rank.tier.c}">${rank.tier.name}</span><i class="ic-chip"></i></div>
        <div class="ic-who"><img src="${safeUrl(user.avatar?.large)}" alt=""><div><b>${esc(user.name)}</b>
          <small>Rider since ${since}${user.canWrite ? '' : ', read only'}</small></div></div>
        <div class="ic-stats">
          <div><b>${s.count}</b>${plural(s.count, 'title')}</div>
          <div><b>${s.episodesWatched.toLocaleString()}</b>${plural(s.episodesWatched, 'episode')}</div>
          <div><b>${(s.minutesWatched / 1440).toFixed(1)}</b>days riding</div>
          <div><b>${s.meanScore ? Math.round(s.meanScore) : '–'}</b>mean score</div>
        </div>
        <div class="ic-stripes">${genres.map(g => `<i style="--w:${g.count};--c:var(--${GENRE_COLOR[g.genre] || 'hibiya'})"></i>`).join('')}</div>
      </div>
      <div class="persona">
        ${top ? `<p class="hint" style="margin:0">Your anime personality</p><h2>${persona}</h2><p>${blurb}</p>
        <div class="genre-bars">${genres.map(g => `
          <div class="vibe"><span>${esc(g.genre)}</span><div class="bar" style="--c:var(--${GENRE_COLOR[g.genre] || 'hibiya'})"><i style="width:${(g.count / (genres[0]?.count ?? g.count)) * 100}%"></i></div><span>${Math.round((g.count / totalG) * 100)}%</span></div>`).join('')}</div>`
        : `<h2>${persona}</h2><p>${blurb} AniList hasn't calculated stats for this profile yet.</p>`}
        <p style="display:flex;gap:10px;flex-wrap:wrap;margin-top:24px">
          <a class="btn ghost" href="${safeUrl(user.siteUrl) || 'https://anilist.co'}" target="_blank" rel="noopener">Open AniList profile</a>
          <button class="btn ghost" id="card">Share my pass</button>
          <button class="btn ghost" id="logout">Disconnect</button>
        </p>
      </div>
    </div>

    <section id="pending" hidden></section>

    ${rankHTML(rank)}

    <section>
      <div class="section-head"><h2>Tonight's ride</h2></div>
      <div class="tonight" id="tonight">
        <div><b>Can't pick from your Planning list?</b><p class="hint" style="margin:0">${planned ? `You have ${count(planned, 'show')} waiting.` : 'Got a backlog?'} Let the machine choose one.</p></div>
        <button class="btn" id="pick">Pick one for me</button>
      </div>
    </section>

    ${current.length ? `<section><div class="section-head"><h2>Currently riding</h2></div><div class="journeys" id="current"></div></section>` : ''}

    <section>
      <a class="tonight fy-link" href="foryou.html">
        <div><b>Picked for you</b><p class="hint" style="margin:0">Sequels you skipped, shows that match your taste, hidden gems, and your Planning list ranked by fit.</p></div>
        <span class="btn">Open For you</span>
      </a>
      <a class="tonight fy-link" href="tickets.html" style="margin-top:12px">
        <div><b>Ticket stubs</b><p class="hint" style="margin:0">Every show you've completed as a ticket stub, by the year you finished it. Share any one as a picture.</p></div>
        <span class="btn ghost">Open the album</span>
      </a>
      ${BACKUP_SYNC ? `<a class="tonight fy-link" href="sync.html" style="margin-top:12px">
        <div><b>Backup sync <span class="tag${syncOn() ? ' s-COMPLETED' : ''}" style="font:700 .72rem var(--body);vertical-align:middle">${syncOn() ? (simklConnected() ? 'On, Simkl connected' : 'On') : 'Off'}</span></b>
          <p class="hint" style="margin:0">Copy your AniList list to Simkl when you press a button, as a backup next to MAL-Sync. Off until you turn it on.</p></div>
        <span class="btn ghost">${syncOn() ? 'Open' : 'Set up'}</span>
      </a>` : ''}
    </section>`;

  $('#logout').onclick = disconnect;
  const INK = ['#f39700', '#e60012', '#00a7db', '#00a650', '#9b7cb6', '#00ada9', '#bb641d', '#d7c447'];
  $('#card').onclick = () => void showCard(() => passCard({
    name: user.name, avatar: user.avatar?.large, banner: safeUrl(user.bannerImage) ? user.bannerImage : null, color: pc, since,
    tier: rank.tier, points: rank.points, next: rank.next, pct: rank.pct, persona,
    stats: [[String(s.count), plural(s.count, 'title')], [s.episodesWatched.toLocaleString(), plural(s.episodesWatched, 'episode')], [(s.minutesWatched / 1440).toFixed(1), 'days riding'], [s.meanScore ? String(Math.round(s.meanScore)) : '–', 'mean score']],
    stamps: [rank.stamps.filter(x => x.got).length, rank.stamps.length],
    stampList: rank.stamps.map((x, i) => ({ ...x, c: INK[i % INK.length]! })), // i % length is always an index of INK
  }), `${user.name}-animetro-pass.png`);
  $('#pick').onclick = () => void pick(user, planned);
  pendingSection($('#pending'), { known: current.map(x => x.media), score: v => scoreText(v, scoreFormat)?.label ?? v });
  renderCurrent(user, current.filter(x => !x.media.isAdult || prefs.adult())); // 18+ hidden unless switched on
}

function rankHTML({ points, parts, stamps, i, tier, next, pct }: Ride): string {
  const got = stamps.filter(x => x.got).length;
  const INK = ['ginza', 'marunouchi', 'tozai', 'chiyoda', 'hanzomon', 'namboku', 'fukutoshin', 'yurakucho'];
  return `
    <section class="rider" style="--tc:${tier.c}">
      <div class="section-head"><h2>Rider rank</h2><span class="hint" style="margin:0">${count(points, 'ride point')}</span></div>
      <div class="rank-card">
        <div class="rank-now"><small lang="ja">${tier.jp}</small><b>${tier.name}</b></div>
        <div class="rank-progress">
          <div class="bar big" role="progressbar" aria-valuenow="${Math.round(pct * 100)}" aria-valuemin="0" aria-valuemax="100" aria-label="Progress to next tier"><i style="width:${pct * 100}%"></i></div>
          <p>${next ? `<b>${(next.at - points).toLocaleString()}</b> ${plural(next.at - points, 'point')} to <b class="tier-name" style="--tc:${next.c}">${next.name}</b> <span lang="ja">${next.jp}</span>` : 'Top of the line. There is no next stop, only stars.'}</p>
        </div>
      </div>
      <ol class="tier-line">${TIERS.map((t, j) => `
        <li class="${j < i ? 'passed' : j === i ? 'now' : ''}" style="--c:${t.c}" tabindex="0"><i></i><b>${t.name}</b><small>${t.at.toLocaleString()}</small>
          <span class="tip" role="tooltip">${t.about}<small>${j < i ? 'Passed' : j === i ? "You're here" : `${count(t.at - points, 'point')} to go`}</small></span></li>`).join('')}</ol>
      <div class="points">${parts.map(([k, v, how]) => `<div><b>${v.toLocaleString()}</b><span>${k}</span><small>${how}</small></div>`).join('')}</div>
    </section>
    <section>
      <div class="section-head"><h2>Station stamps</h2><span class="hint" style="margin:0">${got} of ${stamps.length} collected</span></div>
      <div class="stamps">${stamps.map((x, j) => `
        <div class="stamp${x.got ? ' got' : ''}" style="--c:var(--${INK[j % INK.length]});--r:${((j * 37) % 24) - 12}deg"${x.got ? ' tabindex="0"' : ''}>
          <span class="ink" lang="ja" aria-hidden="true">${x.k}</span><b>${x.name}</b>
          ${x.got ? `<small>Collected</small><span class="tip" role="tooltip">${x.how}</span>`
            : `<small>${x.how}</small>${x.need > 1 ? `<span class="stamp-bar" title="${x.have.toLocaleString()} of ${x.need.toLocaleString()}"><i style="width:${(x.have / x.need) * 100}%"></i></span><small class="stamp-n">${x.have.toLocaleString()} / ${x.need.toLocaleString()}</small>` : ''}`}
        </div>`).join('')}</div>
    </section>`;
}

// episodes out so far, for the bar and +1; only a known final count can complete the show
const outSoFar = (m: Current['media']): number => m.episodes || (m.nextAiringEpisode ? m.nextAiringEpisode.episode - 1 : 0);
function renderCurrent(user: Rider, list: Current[]): void {
  const el = $maybe('#current');
  if (!el) return;
  el.innerHTML = list.map(({ progress, media: m }) => {
    const total = outSoFar(m);
    return `
      <div class="journey${nsfw(m)}" data-id="${m.id}" style="--c:${tint(m, 'var(--platform)')}">
        <a href="line.html?id=${m.id}"><img src="${cover(m, 'medium')}" alt=""></a>
        <div><a href="anime.html?id=${m.id}" style="text-decoration:none"><b>${esc(title(m))}</b></a>
          <div class="bar"><i style="width:${total ? Math.min(100, (progress / total) * 100) : 0}%"></i></div>
          <small>Episode <span data-progress>${progress}</span>${total ? ` of ${total}` : ''}</small><small class="unsure" data-unsure></small></div>
        <span data-do></span>
      </div>`;
  }).join('');
  // What each card shows (these are your Watching entries). A +1 is saved only if AniList still has the entry like
  // that (saveChecked), and AniList's answer, saved or changed elsewhere, is what the card shows next. One AniList never
  // confirmed offers Check list instead of another +1, until a read finds out (as Pending changes above does).
  type Shown = Pick<MediaList, 'status' | 'progress'>;
  const shown = new Map(list.map(({ progress, media: m }): [number, Shown] => [m.id, { status: 'CURRENT', progress }]));
  const shows = new Map(list.map(({ media: m }) => [m.id, m]));
  const saving = new Set<number>(), once = lock<number>(); // one save or check per show at a time
  const late = new Map<number, Settled>(); // found out about by another read while a card's own job was on its way
  const odd = new Map<number, string>(); // what two reads disagreed about, or why a save was held back: the card offers Check list until one can say
  const buttons = new Map<number, string>(); // what each card's button was last drawn as
  const card = (id: number) => $maybe(`.journey[data-id="${id}"]`, el);
  const draw = (id: number, unsure = openChanges().get(id)): void => {
    const c = card(id), e = shown.get(id), m = shows.get(id);
    if (!c || !e || !m) return;
    const p = e.progress ?? 0, total = outSoFar(m), off = saving.has(id) ? ' disabled' : '';
    $('[data-progress]', c).textContent = String(p);
    $('.bar i', c).style.width = `${total ? Math.min(100, (p / total) * 100) : 0}%`;
    $('[data-unsure]', c).textContent = unsure ? mayBe(unsure.sent) : odd.get(id) ?? '';
    // no +1 once you've caught up with what's out, or the show was finished, paused or removed elsewhere
    const html = !user.canWrite ? '' : unsure || odd.has(id) ? `<button class="tag" data-check aria-label="Check list for ${esc(title(m))}"${off}>↻ Check list</button>`
      : e.status === 'CURRENT' && (!total || p < total) ? `<button class="tag add" data-plus="${id}"${off}>+1</button>` : '';
    if (buttons.get(id) === html) return; // the same button stays, and keeps keyboard focus
    buttons.set(id, html);
    const slot = $('[data-do]', c), had = slot.contains(document.activeElement);
    slot.innerHTML = html;
    if (had) refocus(c, ['[data-do] button:enabled', 'a[href^="anime.html"]']);
  };
  list.forEach(({ media: m }) => draw(m.id));
  const learn = (id: number, now: Fields | null | undefined): void => { late.delete(id); odd.delete(id); shown.set(id, now ? { status: now.status ?? null, progress: now.progress ?? 0 } : { status: null, progress: shown.get(id)?.progress ?? 0 }); };
  // A card's one job: its button is off while it runs, and focus comes back to the button that takes its place.
  const run = (id: number, b: HTMLButtonElement, job: () => Promise<void>) => once(id, async () => {
    const hold = holdFocus(document, el, b);
    saving.add(id);
    late.delete(id);
    b.disabled = true;
    buttons.delete(id); // not as drawn any more
    try { await job(); } finally { saving.delete(id); }
    const other = late.get(id);
    if (other) learn(id, other.now); // the job itself didn't find out
    const to = hold.settle(() => null, [`.journey[data-id="${id}"] button`, `.journey[data-id="${id}"] a`]);
    draw(id);
    refocus(el, to);
  });
  el.addEventListener('click', e => {
    const b = closest<HTMLButtonElement>(e, 'button'), id = Number(closest<HTMLElement>(e, '.journey')?.dataset['id']);
    if (!b || !id) return;
    if ('check' in b.dataset) {
      void run(id, b, async () => {
        const r = await checkEntry(id, () => late.get(id));
        late.delete(id);
        if (r.entry !== undefined) learn(id, r.entry);
        if (r.again) odd.set(id, r.said);
        toast(r.said);
      });
      return;
    }
    // the show itself, not the bar's total: only a known final count completes it, never the episodes aired so far
    const seen = shown.get(id), change = nextEpisode(seen, shows.get(id));
    if (!change) { b.remove(); return; } // already at the final episode: nothing to log
    void run(id, b, async () => {
      const r = await saveChecked([{ id, seen, change }]), now = r.saved.get(id);
      if (now) {
        const p = now.progress ?? change.progress, finished = now.status === 'COMPLETED';
        late.delete(id);
        shown.set(id, { status: now.status ?? 'CURRENT', progress: p });
        chime(finished ? 'done' : 'tick');
        toast(finished ? 'Completed. End of the line!' : `Episode ${p} logged`);
      } else if (r.changed.has(id)) {
        // logged somewhere else meanwhile: show it as it is now, and log nothing
        const now = r.changed.get(id) ?? null;
        learn(id, now);
        toast(`Changed somewhere else: ${describeEntry(now)} now. Nothing was logged.`);
      } else if (r.held.length) { // another tab changed or checked it meanwhile
        const said = overtaken(late.get(id), seen);
        late.delete(id);
        odd.set(id, said);
        toast(said);
      } else toast(notSaved(r, change));
    });
  });
  // found out about somewhere else: Pending changes says what, the card shows what AniList has
  changes.on({ settled: s => {
    const id = s.change.media;
    if (s.change.rider !== user.id || !shown.has(id) || !setsEntry(s.change)) return;
    if (saving.has(id)) { late.set(id, s); return; }
    if (odd.has(id)) odd.set(id, alsoFound(s)); // which check saw the list last isn't known: only the card's next one can tell
    else learn(id, s.now);
    draw(id);
  } });
  let open = openChanges();
  watchPending(() => {
    const now = openChanges();
    for (const id of new Set([...open.keys(), ...now.keys()])) if (open.get(id)?.id !== now.get(id)?.id && !saving.has(id)) draw(id, now.get(id));
    open = now;
  });
}

async function pick(user: Rider, total: number): Promise<void> {
  $<HTMLButtonElement>('#pick').disabled = true;
  try {
    const m = await pickPlanned(user.id, total, { adult: prefs.adult });
    $('#tonight').className = `tonight${nsfw(m)}`;
    $('#tonight').innerHTML = `
      <img src="${cover(m)}" alt="">
      <div><b>${esc(title(m))}</b><p class="hint" style="margin:0 0 12px">${[m.seasonYear, m.episodes && count(m.episodes, 'episode'), m.averageScore && `${m.averageScore}%`].filter(Boolean).join(', ')}. ${esc((m.genres || []).slice(0, 3).join(', '))}.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn" href="line.html?id=${m.id}">See watch order</a><button class="btn ghost" id="pick">Pick again</button></div></div>`;
    $('#pick').onclick = () => void pick(user, total);
  } catch (e) { toast(message(e)); $<HTMLButtonElement>('#pick').disabled = false; }
}

function connect(): void {
  textOnly();
  // where AniList must send a rider's own client back to: this page (the Mac app and a configured site log in with
  // their own client, so they never show this setup)
  const redirect = location.origin + location.pathname;
  page.innerHTML = `
    <section>
      <h1 style="font-size:clamp(2rem,5vw,3.4rem)">Get your pass</h1>
      <p class="hint" style="font-size:1rem;max-width:60ch">Connect AniList to see your progress on every watch-order line, get picks based on what you loved, and add shows to your lists from here.</p>
      <div class="connect">
        ${builtInLogin() ? `<div>
          <h3>Log in with AniList</h3>
          <p class="hint" style="margin:0">AniList asks you to approve Animetro, then sends you straight back. Animetro can then update your lists. You can revoke it any time in your AniList settings under Apps.</p>
          <a class="btn" href="${esc(loginUrl())}" style="justify-self:start">Log in with AniList</a>
        </div>` : `<div>
          <h3>Log in with AniList</h3>
          <p class="hint" style="margin:0">Lets Animetro update your lists. On this address AniList needs a free client ID from you once:</p>
          <ol>
            <li>Open <a href="https://anilist.co/settings/developer" target="_blank" rel="noopener">anilist.co/settings/developer</a> and choose Create new client.</li>
            <li>Name it anything. Set the redirect URL to <code>${esc(redirect)}</code></li>
            <li>Paste the client ID it gives you below.</li>
          </ol>
          <form id="oauth"><input name="client" inputmode="numeric" placeholder="Client ID" value="${esc(clientId())}" required><button class="btn">Log in with AniList</button></form>
        </div>`}
        <div>
          <h3>Just use a username</h3>
          <p class="hint" style="margin:0">No setup needed. Read only: you'll see your progress and picks, but can't change your lists. Your AniList list must be public.</p>
          <form id="uname"><input name="name" placeholder="AniList username" required><button class="btn ghost">Look up</button></form>
        </div>
      </div>
      <p class="hint" style="margin-top:24px">Only your login token or username is saved, in this browser, and for up to 7 days any list change AniList never confirmed, so it can be checked. Everything else is fetched live from AniList.</p>
    </section>`;
  const oauth = $maybe<HTMLFormElement>('#oauth');
  if (oauth) oauth.onsubmit = e => { e.preventDefault(); setClientId(input(oauth, 'client').value); location.href = loginUrl(); };
  const uname = $<HTMLFormElement>('#uname');
  uname.onsubmit = async e => {
    e.preventDefault();
    const name = input(uname, 'name').value;
    useUsername(name);
    let u;
    try { u = await me(); } catch (err) { logout(); toast(message(err)); return; }
    if (!u) { logout(); toast(`No AniList user called "${name}".`); return; }
    location.reload();
  };
}

// Disconnect: signs you out of AniList in this browser, and forgets the list changes AniList hasn't confirmed for the
// account (backend/library/unconfirmed.ts), which only that account could ever check: the unconfirmed ones, and any still
// on their way (in another tab, or whose tab closed before the answer came). So if there are any, it asks first; Cancel
// (or Escape) keeps both the login and the changes. If the login changes while it asks (another tab signed in or out),
// nothing is signed out or forgotten: the page starts over as whoever is signed in now. A login that runs out never
// comes through here, and keeps them for when the same account logs in again. If the page never learned who you are
// (AniList couldn't be reached), none are listed: they are left for that account, and are forgotten after their 7 days.
function disconnect(): void {
  const who = identity(), mine = changes.list(who);
  const go = (): void => {
    const now = identity();
    if (who && (now?.riderId !== who.riderId || now.account !== who.account)) { location.reload(); return; } // not who asked
    if (who?.riderId != null && changes.list(who).length) changes.forget(who.riderId);
    logout();
    location.reload();
  };
  if (!who || !mine.length) { go(); return; }
  const n = mine.length, d = document.createElement('dialog');
  d.className = 'gate';
  d.setAttribute('aria-labelledby', 'forget-title');
  d.innerHTML = `
    <form method="dialog">
      <h2 id="forget-title">Forget ${n === 1 ? 'a change' : `${n} changes`} AniList hasn't confirmed?</h2>
      <p>${n === 1 ? 'A list change you made was' : `${n} list changes you made were`} sent, but AniList hasn't said whether it saved ${n === 1 ? 'it' : 'them'}. This browser keeps ${n === 1 ? 'it' : 'them'} so ${n === 1 ? 'it' : 'they'} can be checked while you're logged in. Disconnecting forgets ${n === 1 ? 'it' : 'them'} here; AniList keeps whatever it saved.</p>
      <div class="gate-actions"><button class="btn ghost" value="cancel">Cancel</button><button class="btn" value="forget">Disconnect and forget</button></div>
    </form>`;
  document.body.append(d);
  d.addEventListener('close', () => { d.remove(); if (d.returnValue === 'forget') go(); });
  d.returnValue = '';
  d.showModal();
}

// A form's named text field (form.name is the form's own name, so fields are looked up by name).
const input = (f: HTMLFormElement, name: string) => f.elements.namedItem(name) as HTMLInputElement;

if (loginRejected) toast("Ignored a login link this app didn't start. Log in from this page instead.");
// Backup sync is paused, so My pass doesn't offer it. Someone who set it up before still finds the way to make this
// browser forget their Simkl details, logged in or not, and even when AniList can't be reached.
function simklLeftover(): void {
  if (BACKUP_SYNC || !simklStored()) return;
  const el = document.createElement('section');
  el.innerHTML = `
    <a class="tonight fy-link" href="sync.html">
      <div><b>Backup sync <span class="tag" style="font:700 .72rem var(--body);vertical-align:middle">Paused</span></b>
        <p class="hint" style="margin:0">Backup sync is paused, and Animetro sends Simkl nothing. This browser still keeps your Simkl details from before.</p></div>
      <span class="btn ghost">Forget Simkl</span>
    </a>`;
  page.append(el);
}
// Kodama's look, above the livery. Not while this page is a sign-in or error screen: she is never on those (docs/brand.md).
function kodama(): void {
  if (document.documentElement.dataset['brand'] === 'text') return;
  const el = document.createElement('section');
  el.id = 'kodama';
  page.append(el);
  kodamaPicker(el);
}
// The livery picker sits at the bottom of My pass, logged in or not.
function livery(): void {
  const el = document.createElement('section');
  el.id = 'livery';
  page.append(el);
  picker(el);
}
// My pass is where you fix your connection, so an error here never takes away the way out:
// Try again, or Disconnect and start over.
function stuck(err: unknown): void {
  textOnly();
  page.innerHTML = `<section class="fy-hero"><h1>My pass</h1>
    <p class="hint" style="font-size:1rem;max-width:60ch" role="alert">${esc(message(err))}</p>
    <p style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn" id="retry">Try again</button><button class="btn ghost" id="logout">Disconnect</button></p></section>`;
  $('#retry').onclick = () => location.reload();
  $('#logout').onclick = disconnect;
}
boot().catch(stuck).finally(() => { simklLeftover(); kodama(); livery(); });
