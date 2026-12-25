import { me } from '../../backend/account/index.js';
import { prefs } from '../shell/prefs.js';
import { header } from '../shell/header.js';
import { art, textOnly } from '../brand/kodama.js';
import { $ } from '../shell/dom.js';
import { esc } from '../shell/escape.js';
import { STATUS } from '../shell/labels.js';
import { card } from '../shell/cards.js';
import { fail } from '../shell/messages.js';
import { forYou, type Fit } from '../../backend/discovery/index.js';

header();
const page = $('#page');

async function boot(): Promise<void> {
  const user = await me();
  if (!user) {
    textOnly();
    page.innerHTML = `<section class="fy-hero"><h1>Picks need a pass</h1>
      <p class="hint" style="font-size:1rem;max-width:56ch">Connect your AniList (a username is enough) and this page reads what you've watched to find what to watch next: sequels you skipped, shows that fit your taste, and hidden gems.</p>
      <a class="btn" href="pass.html">Connect AniList</a></section>`;
    return;
  }

  const p = await forYou(user.id, { adult: prefs.adult });
  const { scored, list, after } = p;
  const topTags = p.tags.slice(0, 6);
  const pill = (r: Fit) => `<span class="match" style="--m:${r.pct}"><b>${r.pct}% match</b>${r.why.length ? `<i>${esc(r.why.join(', '))}</i>` : ''}</span>`;
  const grid = (items: string[]) => `<div class="grid">${items.join('')}</div>`;
  const section = (h: string, hint: string, items: string[]) => items.length ? `<section><div class="section-head"><h2>${h}</h2></div><p class="hint">${hint}</p>${grid(items)}</section>` : '';
  const entry = (id: number) => (list.has(id) ? { status: list.get(id) } : undefined);

  const nextStops = p.next.map(({ m, r }) => card(m, entry(m.id), `<span class="because">After ${esc(after.get(m.id))}</span>${pill(r)}`));
  const line = p.line.map(({ m, r }) => card(m, undefined, pill(r)));
  const gems = p.gems.map(({ m, r }) => card(m, undefined, pill(r)));
  const fans = p.fans.map(({ m, r, because }) =>
    card(m, undefined, `<span class="because">Fans of ${esc(because[0])}${because.length > 1 ? ` and ${because.length - 1} more` : ''}</span>${pill(r)}`));
  const plan = p.plan.map(({ m, r }) => card(m, entry(m.id), pill(r)));

  page.innerHTML = `
    <section class="fy-hero">
      <p class="hint" style="margin:0">Picked for</p>
      <h1 style="--n:${user.name.length}">${esc(user.name)}</h1>
      ${topTags.length ? `<p class="fy-taste">Your ticket is punched for
        ${p.tags.slice(0, 8).map(k => `<a class="tag" href="explore.html?tags=${encodeURIComponent(k)}&fresh=1">${esc(k)}</a>`).join('')}</p>
        <p class="hint">Read from the tags on everything you've watched, weighted by ${scored ? 'how you scored them' : 'how much you watch them'}. Nothing below is on your list yet${list.size ? '' : ' (your list looks empty)'}.</p>`
      : `<p class="hint">AniList hasn't built stats for this profile yet. Watch and score a few shows and this page fills up.</p>`}
    </section>
    ${section('Next stops', `Sequels to shows you finished but never started. ${after.size > 50 ? 'Showing the best of ' + after.size + '.' : ''}`, nextStops)}
    ${section('Your taste line', `Popular, well-rated shows that match the tags you ${scored ? 'rate highest' : 'watch most'}.`, line)}
    ${section('Hidden gems for you', 'Under 15,000 viewers, scored 70%+, and on your wavelength.', gems)}
    ${section('Fans of your favourites also loved', `Recommended by people who loved the shows you ${scored ? 'scored highest' : 'finished most recently'}.`, fans)}
    ${section('Your Planning list, best first', `Your ${STATUS.PLANNING} list, sorted by how well each show fits your taste.`, plan)}
    ${[nextStops, line, gems, fans, plan].every(a => !a.length) ? `<p class="empty">Nothing to suggest yet. Complete and score a few shows on AniList first.${art('empty', 'kodama-empty')}</p>` : ''}`;
}

boot().catch(err => fail(page, err));
