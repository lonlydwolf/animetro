// "Choose your Kodama" on My pass: the four looks she comes in, and what the one you wear does to a ticket and a line card.
// A choice counts at once (kodama.ts keeps it). It never changes your livery: the one that matches has its own button.
import { toast } from '../shell/messages.js';
import { livery, setLivery } from '../shell/themes.js';
import { cards, pack, packFile, setPack } from './kodama.js';
import { PACKS, packOf } from './packs.js';
import type { LineCardData, StubCardData } from './cards/types.js';

// Shows that don't exist, so the examples look the same for everybody, logged in or not.
const TICKET: StubCardData = {
  no: '0214', name: 'Signal of the Snow Garden', color: '#3f6fc4', cover: 'packs/example-cover.svg', kind: 'TV · 24 stops', origin: 'Ep 1', terminus: 'Ep 24', single: false, stops: 24,
  boarded: '3 Feb 2026', arrived: '12 Mar 2026', ride: '9h 36m', days: 38, score: { text: '8.5', out: '/10' }, rewatch: null, rider: 'test_rider', nth: '214th',
};
const LINE: LineCardData = {
  name: 'Paper Lantern Express', color: '#e4572e', banner: null, facts: ['6 stops', '51 episodes', '21h 50m ride time', 'release order'], progress: 58, rider: 'test_rider',
  stops: [
    { name: 'Season 1', kind: '12 ep', state: 'done' }, { name: 'Season 2', kind: '13 ep', state: 'done' }, { name: 'The Lamplighter’s Road', kind: 'Movie', state: 'done' },
    { name: 'Season 3', kind: '12 ep', state: 'here' }, { name: 'Side Story: Rain on Platform Nine', kind: 'OVA', state: 'todo' }, { name: 'Final Season', kind: '12 ep', state: 'todo' },
  ],
};

/** Draws the picker into el (names and descriptions are fixed strings from packs.ts, so no escaping needed). */
export function kodamaPicker(el: HTMLElement): void {
  const example = (of: string, caption: string) => `<figure><canvas data-example="${of}" width="1200" height="675" role="img"></canvas><figcaption>${caption}</figcaption></figure>`;
  el.innerHTML = `
    <div class="section-head"><h2 id="k-title">Choose your Kodama</h2></div>
    <p class="k-intro">Same cat, same app, drawn by a different hand. This changes the header, the pictures around the app, your ticket stubs and what you share. Your livery stays as it is.</p>
    <div class="k-pick" role="group" aria-labelledby="k-title">${PACKS.map((p, i) => `
      <button class="k-look" type="button" data-look="${p.id}">
        <img src="${packFile('icon-macos.svg', p.id)}" alt="" width="176" height="176" loading="lazy" draggable="false">
        <b>${p.name}</b> <small>${p.about}</small>${i ? '' : ' <em>Default</em>'}
      </button>`).join('')}</div>
    <div class="k-show">
      ${example('ticket', 'Your tickets')}
      ${example('line', 'Watch orders you share')}
      <div><h3></h3><p>There's a livery to match. You can switch back to yours any time.</p><button class="btn ghost" type="button" data-match></button></div>
    </div>`;
  const looks = [...el.querySelectorAll<HTMLElement>('[data-look]')], examples = [...el.querySelectorAll<HTMLCanvasElement>('[data-example]')];
  const name = el.querySelector('.k-show h3'), match = el.querySelector<HTMLElement>('[data-match]');

  // Changed in place, so whatever has the focus keeps it.
  const update = (): void => {
    const { id, name: called } = pack(), on = livery() === id;
    for (const b of looks) b.setAttribute('aria-pressed', String(b.dataset['look'] === id));
    if (name) name.textContent = called;
    if (match) { match.textContent = on ? `Using the ${called} livery` : `Use the ${called} livery`; match.setAttribute('aria-disabled', String(on)); }
  };

  // The examples are drawn by the pack itself, once somebody can see them.
  let near = false, drawn = '', drawing = 0; // whose examples are there or on their way, and the number of the latest drawing
  const clear = (): void => examples.forEach(c => { c.width = 1200; c.removeAttribute('aria-label'); }); // setting the width empties it
  const draw = async (): Promise<void> => {
    const { id, name: called } = pack();
    if (drawn !== id) { drawn = ''; drawing++; } // another look, even while nobody sees them: the last one's drawing is given up
    if (!near || drawn) return;
    drawn = id;
    const mine = drawing;
    try {
      const c = await cards(), made = await Promise.all([c.ticket(TICKET), c.line(LINE)]);
      if (mine !== drawing) return;
      examples.forEach((canvas, i) => {
        const card = made[i], g = canvas.getContext('2d');
        if (!card || !g) return;
        g.imageSmoothingQuality = 'high';
        g.drawImage(card, 0, 0, canvas.width, canvas.height);
        canvas.setAttribute('aria-label', `An example ${i ? 'watch order' : 'ticket'}, drawn in ${called}`);
      });
    } catch { // couldn't be loaded. Empty frames, not the last look's cards under this one's name; choosing it again tries again
      if (mine !== drawing) return;
      drawn = '';
      clear();
      toast(`Couldn't load the examples for ${called}. Choose it again to retry.`);
    }
  };

  let choices = 0; // only the last one says that it failed: an earlier one was given up for it
  const choose = async (id: string): Promise<void> => {
    const mine = ++choices;
    if (await setPack(id)) void draw(); // the look that is on already sends no event, but its examples may still be missing
    else if (mine === choices) toast(`Couldn't load ${packOf(id).name}. Check your connection and try again.`);
  };
  el.addEventListener('click', e => {
    const b = (e.target as Element | null)?.closest<HTMLElement>('[data-look], [data-match]');
    if (b?.dataset['look']) void choose(b.dataset['look']);
    else if (b && livery() !== pack().id) setLivery(pack().id); // aria-disabled still gets the click
  });
  addEventListener('livery', update);
  addEventListener('kodama', () => { update(); void draw(); });
  new IntersectionObserver(seen => { near = seen.at(-1)?.isIntersecting ?? near; void draw(); }, { rootMargin: '200px' }).observe(examples[0]?.closest('.k-show') ?? el);
  update();
}
