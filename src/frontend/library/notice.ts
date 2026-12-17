// The notice for a list change that wasn't saved, or that AniList has something else for, as found out without you asking:
// by the one automatic check, or by a list a page loads anyway (Home, Rapid rating). Only when the page you are on doesn't
// show that itself. It is the only word you get then: what's settled is forgotten at once (backend/library/unconfirmed.ts).
// Only the tab you are using says it, as the account the change was made with; it asks AniList nothing, changes nothing
// and keeps nothing: it is gone when you dismiss it, leave the page or the login changes. One that was saved after all
// isn't news, and one nobody could find out about stays on My pass.
import { identity } from '../../backend/account/index.js';
import { title } from '../../backend/integrations/anilist/media.js';
import { changes, knownName, type Settled } from '../../backend/library/index.js';
import { esc } from '../shell/escape.js';
import { prefs } from '../shell/prefs.js';
import { foundOut } from './plan.js';

const told = new WeakMap<Settled, () => boolean | Promise<boolean>>();
/**
 * The page shows what became of this change itself, so no notice is needed. A page that can't say yet (it is still
 * drawing) passes `shows`, which answers once it can.
 */
export const toldHere = (s: Settled, shows: () => boolean | Promise<boolean> = () => true): void => { told.set(s, shows); };

/** Starts listening, for the rider signed in now. */
export function watchOutcomes(): void {
  const owner = identity();
  if (!owner?.canWrite) return;
  const mine = (): boolean => { const now = identity(); return now?.riderId === owner.riderId && now.account === owner.account; };
  const open = new Map<string, Settled>(); // by change; the newest is shown first
  const el = document.createElement('div'); // there from the start, so what comes into it is read out
  el.className = 'notice';
  el.setAttribute('aria-live', 'polite');
  document.body.append(el);
  let from: HTMLElement | null = null; // where keyboard focus came from, to give it back

  const name = (id: number): string => { const m = knownName(id); return m && (!m.isAdult || prefs.adult()) ? title(m) : 'A change to one of your shows'; };
  const draw = (): void => {
    el.innerHTML = open.size ? `<div role="region" aria-label="List changes to look at">
      <ul>${[...open.values()].reverse().map(s => `<li><b>${esc(name(s.change.media))}</b> <span>${esc(foundOut(s))}</span> <a href="anime.html?id=${s.change.media}">Review show</a></li>`).join('')}</ul>
      <button class="btn ghost" type="button">Dismiss</button></div>` : '';
  };
  // 18+ switched on or off in another tab: the names follow, and focus stays on the same control
  const rename = (): void => {
    const i = [...el.querySelectorAll('a, button')].indexOf(document.activeElement as Element);
    draw();
    if (i >= 0) el.querySelectorAll<HTMLElement>('a, button')[i]?.focus({ preventScroll: true });
  };
  const clear = (): void => { if (!open.size) return; open.clear(); draw(); };
  const dismiss = (): void => {
    const back = el.contains(document.activeElement) ? from : null;
    clear();
    if (back?.isConnected) back.focus({ preventScroll: true });
  };
  el.addEventListener('click', e => { if ((e.target as Element).closest('button')) dismiss(); });
  el.addEventListener('keydown', e => { if (e.key === 'Escape') dismiss(); });
  el.addEventListener('focusin', e => { if (e.relatedTarget instanceof HTMLElement && !el.contains(e.relatedTarget)) from = e.relatedTarget; });
  const hear = async (s: Settled): Promise<void> => {
    if (await told.get(s)?.()) return;
    if (!mine() || s.change.rider !== owner.riderId) return;
    if (document.visibilityState !== 'visible' || !document.hasFocus()) return; // another tab, if any, is the one in use
    open.set(s.change.id, s);
    draw();
  };
  // after the page's own listeners, which say toldHere()
  changes.on({ settled: s => { if (s.auto && s.outcome !== 'saved') queueMicrotask(() => void hear(s)); } });
  addEventListener('storage', () => { if (!mine()) clear(); else if (open.size) rename(); }); // the page usually starts over too, but can be kept open
  addEventListener('pagehide', clear); // a page the browser keeps for Back comes back without it
}
