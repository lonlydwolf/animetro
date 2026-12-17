// The notice for a list change the one automatic check found out wasn't saved, or that AniList has something else for,
// when the page you are on doesn't show that itself. It is the only word you get then: what's settled is forgotten at
// once (backend/library/unconfirmed.ts). Only the tab you are using says it, as the account the change was made with; it
// asks AniList nothing, changes nothing and keeps nothing: it is gone when you dismiss it, leave the page or the login
// changes. One that was saved after all isn't news, and one nobody could find out about stays on My pass.
import { identity } from '../../backend/account/index.js';
import { title } from '../../backend/integrations/anilist/media.js';
import { changes, knownName, type Settled } from '../../backend/library/index.js';
import { esc } from '../shell/escape.js';
import { prefs } from '../shell/prefs.js';
import { foundOut } from './plan.js';

const told = new WeakSet<Settled>();
/** The page shows (or is about to show) what became of this change itself, so no notice is needed. */
export const toldHere = (s: Settled): void => { told.add(s); };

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
  const clear = (): void => { if (!open.size) return; open.clear(); draw(); };
  const dismiss = (): void => {
    const back = el.contains(document.activeElement) ? from : null;
    clear();
    if (back?.isConnected) back.focus({ preventScroll: true });
  };
  el.addEventListener('click', e => { if ((e.target as Element).closest('button')) dismiss(); });
  el.addEventListener('keydown', e => { if (e.key === 'Escape') dismiss(); });
  el.addEventListener('focusin', e => { if (e.relatedTarget instanceof HTMLElement && !el.contains(e.relatedTarget)) from = e.relatedTarget; });
  changes.on({ settled: s => queueMicrotask(() => { // after the page's own listeners, which say toldHere()
    if (!s.auto || s.outcome === 'saved' || told.has(s) || !mine() || s.change.rider !== owner.riderId) return;
    if (document.visibilityState !== 'visible' || !document.hasFocus()) return; // another tab, if any, is the one in use
    open.set(s.change.id, s);
    draw();
  }) });
  addEventListener('storage', () => { if (!mine()) clear(); }); // the page usually starts over too, but can be kept open
  addEventListener('pagehide', clear); // a page the browser keeps for Back comes back without it
}
