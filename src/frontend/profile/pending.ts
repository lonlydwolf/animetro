// My pass's Pending changes: the list changes AniList never confirmed for the signed-in rider, what each one was, and
// Check list for one or all of them, which only reads your list (backend/library). It shows only while one needs
// attention or was just found out about. What was found out is kept for this visit only, like the shows' names: nothing
// here is stored. Saves still on their way aren't pending changes; at most it says how many more there are elsewhere.
import { identity, type Identity } from '../../backend/account/index.js';
import { title } from '../../backend/integrations/anilist/media.js';
import { ago } from '../../backend/episodes/index.js';
import { changes, checkList, checkUnconfirmed, pendingChanges, setsEntry, showNames, watchPending, type Settled, type ShowName, type Unconfirmed } from '../../backend/library/index.js';
import { describeEntry, foundOut, intended, type ScoreWords } from '../library/plan.js';
import { $, $maybe } from '../shell/dom.js';
import { toldHere } from '../library/notice.js';
import { esc } from '../shell/escape.js';
import { STATUS } from '../shell/labels.js';
import { prefs } from '../shell/prefs.js';

// What you did, and what the show was before: "You set episode 5 (was Watching, ep 4)".
export function whatYouDid({ sent, before }: Pick<Unconfirmed, 'sent' | 'before'>, score: ScoreWords = String): string {
  if (!setsEntry({ sent })) return `${sent.score ? `You gave it ${score(sent.score)}` : 'You took your score off'}${before?.score ? ` (was ${score(before.score)})` : ''}`;
  if (!before) return `You added it to ${sent.status ? STATUS[sent.status] : 'your list'}${sent.progress ? `, ep ${sent.progress}` : ''}`;
  return `You set ${intended(sent, score)} (was ${before.status === 'PLANNING' && !before.progress ? 'Planning' : describeEntry({ status: before.status ?? null, progress: before.progress ?? 0 })})`;
}
export function since(at: number, now = Date.now()): string {
  const min = Math.floor((now - at) / 60_000);
  return min < 1 ? 'just now' : min < 60 ? `${min} min ago` : min < 1440 ? `${Math.floor(min / 60)} h ago` : ago(at / 1000, now);
}
const count = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : '');
// What a Check all did, counted: what it settled, and how many it couldn't find out about.
export function checkedAll(settled: readonly Settled[], left: number): string {
  const n = (o: Settled['outcome']) => settled.filter(s => s.outcome === o).length;
  const found = [count(n('saved'), 'was saved', 'were saved'), count(n('not-saved'), "wasn't saved", "weren't saved"), count(n('differs'), 'is something else on AniList now', 'are something else on AniList now')].filter(Boolean).join(', ');
  const still = left ? `${found ? `${left} still` : 'Still'} couldn't be checked, so ${left === 1 ? 'it' : 'they'} may or may not be saved. Try again in a moment.` : '';
  return [found && `Checked: ${found}.`, still].filter(Boolean).join(' ') || 'Nothing is left to check.';
}

interface Row { change: Unconfirmed; said?: string; outcome?: Settled['outcome']; early?: boolean }
/** Fills `el` for the rider the page was built for. `known`: shows the page already has the names of. */
export function pendingSection(el: HTMLElement, { known, score }: { known: readonly ShowName[]; score: ScoreWords }): void {
  const owner = identity();
  if (!owner?.canWrite) return;
  const mine = (now: Identity | undefined = identity()) => now?.riderId === owner.riderId && now.account === owner.account;
  const names = new Map(known.map(m => [m.id, m])), asked = new Set<number>(), found = new Map<string, Row>();
  let rows: Row[] = [], busy: number | 'all' | null = null; // what is being checked: a show, or everything

  el.className = 'pending';
  el.setAttribute('aria-labelledby', 'pending-h');
  el.innerHTML = `
    <div class="section-head"><h2 id="pending-h" tabindex="-1">Pending changes <span class="tag" data-count></span></h2><span data-tools></span></div>
    <p class="hint" data-why></p>
    <ul></ul>
    <p class="pending-said" role="status"></p>`;
  const list = $('ul', el), status = $('[role=status]', el);
  const say = (text: string) => { status.textContent = text; };
  // an 18+ show is named only when 18+ is on, here as everywhere
  const name = (id: number) => { const m = names.get(id); return !m ? `Show ${id}` : m.isAdult && !prefs.adult() ? 'An 18+ show' : title(m); };

  const checkLabel = (id: number) => `Check list for ${name(id)}`;
  // Names that arrive change only the words: a button replaced while it's being pressed gets no click
  const rename = (): void => {
    for (const b of list.querySelectorAll<HTMLElement>('[data-name]')) b.textContent = name(Number(b.dataset['name']));
    for (const b of list.querySelectorAll<HTMLElement>('[data-check]')) b.setAttribute('aria-label', checkLabel(Number(b.dataset['check'])));
  };

  // And they wait for a press here to end: a longer name moves the buttons below it from under the pointer. The click ends
  // it, or a moment after the pointer is up, as a tap's click comes a little later and some presses have none.
  // A press that starts before the last one was released takes over the names that wait for it.
  let pressed = Promise.resolve(), release: (next?: Promise<void>) => void = () => {};
  el.addEventListener('pointerdown', () => {
    const last = release;
    pressed = new Promise(done => { release = done; });
    last(pressed); // what waited for the last press now waits for this one
  });
  addEventListener('click', () => release());
  for (const up of ['pointerup', 'pointercancel']) addEventListener(up, () => { setTimeout(release, 300); });

  const draw = (): void => {
    if (!mine()) { // someone else's page now: nothing of this rider's stays on it (session.ts starts it over)
      el.hidden = true;
      rows = []; found.clear(); names.clear();
      list.innerHTML = '';
      say('');
      return;
    }
    const now = pendingChanges(), kept = new Set(now.map(p => p.change.id)), t = Date.now();
    // gone from this browser without this page hearing what became of it
    for (const r of rows) if (!kept.has(r.change.id) && !found.has(r.change.id)) found.set(r.change.id, { ...r, said: r.change.until <= t ? 'Forgotten after 7 days without an answer.' : 'No longer pending: checked in another tab, or replaced by a newer change.' });
    const waiting = now.filter(p => p.stage !== 'sending'), elsewhere = now.filter(p => changes.flying(p.change) === 'elsewhere').length;
    rows = [...waiting.map(p => ({ change: p.change, early: p.stage === 'early' })), ...[...found.values()].filter(r => !kept.has(r.change.id))].sort((a, b) => a.change.at - b.change.at);
    const shown = !el.hidden;
    el.hidden = !rows.length;
    if (el.hidden) { say(''); return; }

    const key = shown && el.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset['key'] ?? '' : null;
    const ready = waiting.filter(p => p.stage === 'open').length, off = busy !== null ? ' aria-disabled="true"' : '';
    $('[data-count]', el).hidden = !waiting.length;
    $('[data-count]', el).textContent = String(waiting.length);
    $('[data-tools]', el).innerHTML = waiting.length ? (ready ? `<button class="btn ghost" data-key="all" data-all${off}>${busy === 'all' ? 'Checking…' : 'Check all'}</button>` : '')
      : '<button class="btn ghost" data-key="done" data-done>Done</button>';
    $('[data-why]', el).textContent = (waiting.length ? "AniList never confirmed these, so each may or may not be saved. Checking only reads your list; nothing is sent again." : 'Nothing is left to check.')
      + (elsewhere ? ` ${elsewhere} more ${elsewhere === 1 ? 'is' : 'are'} still on ${elsewhere === 1 ? 'its' : 'their'} way from another tab.` : '');
    list.innerHTML = rows.map(({ change: c, said, outcome, early }) => `
      <li${outcome ? ` class="${outcome}"` : ''}>
        <div><a data-key="show-${esc(c.id)}" href="anime.html?id=${c.media}"><b data-name="${c.media}">${esc(name(c.media))}</b></a>
          <small>${esc(whatYouDid(c, score))} · ${since(c.at, t)}</small>
          ${said ? `<p>${esc(said)}</p>` : early ? "<p>AniList's answer never came. It can be checked in a minute or two.</p>" : ''}</div>
        ${said || early ? '' : `<button class="tag" data-key="${esc(c.id)}" data-check="${c.media}" aria-label="${esc(checkLabel(c.media))}"${off}>${busy === c.media ? 'Checking…' : '↻ Check list'}</button>`}
      </li>`).join('');
    // focus stays on the same control; one that is gone hands it to the next thing there is to do, or the heading
    if (key !== null) ([...el.querySelectorAll<HTMLElement>('[data-key]')].find(x => x.dataset['key'] === key) ?? ['[data-check]', '[data-all]', '[data-done]', 'h2'].map(s => $maybe(s, el)).find(Boolean))?.focus({ preventScroll: true });

    const ask = rows.map(r => r.change.media).filter(id => !names.has(id) && !asked.has(id));
    if (ask.length) {
      for (const id of ask) asked.add(id);
      void showNames(ask).then(async got => { await pressed; if (!mine() || !got.size) return; got.forEach((m, id) => names.set(id, m)); rename(); });
    }
  };
  const learn = (s: Settled): void => { found.set(s.change.id, { change: s.change, outcome: s.outcome, said: foundOut(s, score) }); };

  async function check(what: number | 'all'): Promise<void> {
    if (busy !== null || !mine()) return;
    busy = what;
    say('Checking your list…');
    draw();
    const r = what === 'all' ? await checkUnconfirmed() : await checkList([what]);
    busy = null;
    if (!mine()) { draw(); return; }
    r.settled.forEach(learn);
    draw();
    const left = rows.filter(x => !x.said && !x.early && (what === 'all' || x.change.media === what)).length;
    say(what === 'all' || !r.settled.length ? (r.settled.length || left ? checkedAll(r.settled, left) : 'Nothing is left to check.')
      : r.settled.map(s => `${name(s.change.media)}: ${foundOut(s, score)}`).join(' '));
  }
  el.addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (!b) return;
    if ('done' in b.dataset) {
      rows = []; found.clear();
      draw();
      return;
    }
    void check('all' in b.dataset ? 'all' : Number(b.dataset['check']));
  });
  addEventListener('ratelimit', e => { if (busy !== null) say(`AniList asked for a pause. Your list is checked in ${e.detail} s.`); });
  // found out about by the one automatic check or another read, here or in another tab
  changes.on({ settled: s => {
    if (!mine() || s.change.rider !== owner.riderId) return;
    const listed = rows.some(r => r.change.id === s.change.id);
    if (!listed) return; // never shown here: this page's own save and its check say what became of it
    toldHere(s);
    learn(s);
    draw();
    if (busy === null) say(`${name(s.change.media)}: ${foundOut(s, score)}`);
  } });
  watchPending(draw);
}
