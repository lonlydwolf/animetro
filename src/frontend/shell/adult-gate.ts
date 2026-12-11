import { prefs } from '../../api.js';
import { $, $maybe } from './dom.js';

// The 18+ switch. A native <dialog>; saving reloads so every query picks up the new setting.
// The form's two checkboxes, by name. (Not f.blur: that name is also HTMLElement's blur() method.)
const checkbox = (f: HTMLFormElement, name: 'adult' | 'blur') => f.elements.namedItem(name) as HTMLInputElement;
export function adultGate(): void {
  let d = $maybe<HTMLDialogElement>('#gate');
  if (!d) {
    d = document.createElement('dialog');
    d.id = 'gate';
    d.className = 'gate';
    d.innerHTML = `
      <form method="dialog">
        <span class="roundel" aria-hidden="true">18</span>
        <h2>Late-night service</h2>
        <p>AniList marks hentai and other explicit anime as 18+. Animetro keeps them off the line unless you turn them on. Only do this if you're 18 or older and it's legal where you live.</p>
        <label class="check"><input type="checkbox" name="adult"> Show 18+ titles. I'm 18 or older.</label>
        <label class="check"><input type="checkbox" name="blur"> Blur 18+ covers until I hover over them</label>
        <div class="gate-actions"><button class="btn ghost" value="cancel">Cancel</button><button class="btn" value="save">Save</button></div>
      </form>`;
    document.body.append(d);
    const dialog = d;
    dialog.addEventListener('close', () => {
      if (dialog.returnValue !== 'save') return;
      const f = $<HTMLFormElement>('form', dialog);
      prefs.set(checkbox(f, 'adult').checked, checkbox(f, 'blur').checked);
      location.reload();
    });
  }
  const f = $<HTMLFormElement>('form', d);
  checkbox(f, 'adult').checked = prefs.adult();
  checkbox(f, 'blur').checked = prefs.blur();
  d.returnValue = '';
  d.showModal();
}
