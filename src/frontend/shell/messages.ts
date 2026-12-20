// What a page tells you: the toast, why something failed, and why your list is missing.
import { UnknownUser } from '../../backend/account/index.js';
import { $maybe } from './dom.js';
import { esc } from './escape.js';
import { textOnly } from './brand.js';

const toastTimers = new WeakMap<Element, ReturnType<typeof setTimeout>>();
export function toast(msg: string): void {
  let t = $maybe('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  const shown = t;
  shown.textContent = msg;
  shown.classList.add('show');
  clearTimeout(toastTimers.get(shown));
  toastTimers.set(shown, setTimeout(() => shown.classList.remove('show'), 3500));
}

// What to show for an error: its message, or the thing thrown when it has none.
export const message = (err: unknown): string => String((err instanceof Error ? err.message : (err as { message?: unknown } | null)?.message) || err);

// Pages with public content (a show, a line) still render when who you are can't be read; this says why
// your list, progress and save buttons are missing.
export const listNote = (err: unknown): string => `<span class="hint list-note" role="status">Couldn't load your list (${esc(message(err).replace(/\.$/, ''))}). <a href="pass.html">My pass</a></span>`;

// An unknown saved username can't be fixed by trying again, so that error points to where it can be.
export const fail = (el: Element, err: unknown): void => {
  textOnly(); // an error screen: no Kodama, not even the cab in the header
  el.innerHTML = `<p class="empty">${esc(message(err))}${err instanceof UnknownUser ? ' <a href="pass.html">Change it on My pass</a>' : ''}</p>`;
};
