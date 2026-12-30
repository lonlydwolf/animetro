// A newer version of the Mac app: a badge in the header when one is out, a button that looks for one (About, My pass), and
// the dialog with what's new and how to get it. In a browser there is none of it.
import { canBeOutdated, checkNow, checkQuietly, dmgOf, knownUpdate, noteLines, pageOf, type Release } from '../../backend/updates/index.js';
import { $, $maybe } from '../shell/dom.js';
import { toast } from '../shell/messages.js';
import { VERSION } from '../shell/version.js';

const BREW = 'brew upgrade --cask animetro';
const ARROW = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// The badge, from what is known already; then the quiet check, which nothing waits for.
export function watchUpdates(): void {
  if (!canBeOutdated()) return;
  badge(knownUpdate(VERSION));
  void checkQuietly(VERSION).then(found => badge(found ?? knownUpdate(VERSION)));
  addEventListener('pageshow', e => { if (e.persisted) badge(knownUpdate(VERSION)); }); // Back: the page as it was left
}

function badge(release: Release | null): void {
  const old = $maybe<HTMLButtonElement>('.update-badge');
  if (!release) { old?.remove(); return; }
  const b = old ?? document.createElement('button'); // the same one stays, and keeps the keyboard's focus
  if (!old) {
    b.type = 'button';
    b.className = 'mode-btn update-badge';
    b.innerHTML = ARROW;
    $('.top-end').prepend(b);
  }
  b.title = `Update available: Animetro ${release.version}`;
  b.setAttribute('aria-label', b.title);
  b.onclick = () => show(release);
}

// Adds "Check for updates" to `el`. It always asks, and always says what came of it.
export function updateButton(el: Element): void {
  if (!canBeOutdated()) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn ghost';
  b.id = 'check-updates';
  b.textContent = 'Check for updates';
  let asking = false;
  b.onclick = async () => {
    if (asking) return;
    asking = true;
    b.setAttribute('aria-disabled', 'true'); // not disabled, which would drop the keyboard's focus
    b.textContent = 'Checking…';
    try {
      const found = await checkNow(VERSION);
      badge(found);
      if (found) show(found); else toast(`You're up to date: ${VERSION} is the latest version.`);
    } catch { toast("Couldn't check for updates. Try again later."); }
    asking = false;
    b.removeAttribute('aria-disabled');
    b.textContent = 'Check for updates';
  };
  el.append(b);
}

function show(release: Release): void {
  if ($maybe('.update-dialog')) return;
  const d = document.createElement('dialog');
  d.className = 'gate update-dialog';
  d.setAttribute('aria-labelledby', 'update-title');
  // release.version is three numbers (release.ts); the notes go in below, as text only
  d.innerHTML = `
    <form method="dialog">
      <h2 id="update-title">Update available</h2>
      <p>Animetro ${release.version} is out. You have ${VERSION}.</p>
      <div class="update-notes" role="region" aria-label="What's new" tabindex="0"></div>
      <p>Download it and replace the app in Applications (<a href="${pageOf(release.version)}" target="_blank" rel="noopener">how to install</a>). If you use Homebrew, run this in Terminal instead. New versions get there within a day.</p>
      <div class="update-brew"><code>${BREW}</code><button class="tag drop" type="button" data-brew>Copy</button></div>
      <div class="gate-actions"><button class="btn ghost" value="close">Not now</button><a class="btn" href="${dmgOf(release.version)}" target="_blank" rel="noopener">Download .dmg</a></div>
    </form>`;
  const notes = $('.update-notes', d);
  let list: HTMLUListElement | null = null;
  for (const { kind, text } of noteLines(release.notes)) {
    const line = document.createElement(kind === 'heading' ? 'h3' : kind === 'item' ? 'li' : 'p');
    line.textContent = text;
    if (kind !== 'item') { list = null; notes.append(line); continue; }
    if (!list) { list = document.createElement('ul'); notes.append(list); }
    list.append(line);
  }
  if (!notes.childElementCount) notes.remove();
  const copy = $<HTMLButtonElement>('[data-brew]', d); // not data-copy, which an anime page listens for
  // said on the button: a toast would be behind the dialog
  const said = (what: string) => { copy.textContent = what; };
  copy.setAttribute('aria-live', 'polite');
  copy.onclick = () => void navigator.clipboard.writeText(BREW).then(() => said('Copied'), () => said("Couldn't copy"));
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
}
