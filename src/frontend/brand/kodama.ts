// Which look Kodama wears: the pack in use, its files, and changing it on an open page. boot.ts puts the saved choice on
// <html> and loads its stylesheet before the page paints; the pack's pictures and card code load when they are needed.
import { store } from '../../platform/storage.js';
import { PACKS, packOf, type Pack } from './packs.js';
import type { PackCards } from './cards/types.js';

declare global { interface WindowEventMap { kodama: Event } }

const KEY = 'animetro.kodama';
const root = (): HTMLElement => document.documentElement;

/** The pack in use. */
export const pack = (): Pack => packOf(root().dataset['kodama']);
/** One of its files, as a page addresses it. */
export const packFile = (name: string, id = pack().id): string => `packs/${id}/${name}`;
/** Its share cards. */
export const cards = (): Promise<PackCards> => pack().cards();

/** Her picture, where docs/brand.md places her: decoration beside real text, so it has no alt text. It follows the pack. */
export const art = (pose: 'loading' | 'empty' | 'complete', extra = ''): string =>
  `<img class="kodama-art${extra ? ` ${extra}` : ''}" src="${packFile(`pose-${pose}.webp`)}" data-pack-file="pose-${pose}.webp" alt="" draggable="false">`;

/**
 * This is an error, account or sign-in screen: she never appears on one (docs/brand.md), so the header keeps only the
 * name. Call it as the page becomes one, before or after the header is drawn, and with false once a new try worked.
 * Some unit tests have no document.
 */
export function textOnly(on = true): void {
  const el = (globalThis as { document?: Partial<Document> }).document?.documentElement;
  if (el && on) el.dataset['brand'] = 'text';
  else if (el) delete el.dataset['brand'];
}

const sheets = (): HTMLLinkElement[] => [...document.querySelectorAll<HTMLLinkElement>('link[data-pack]')];
function load(id: string): Promise<HTMLLinkElement | null> {
  return new Promise(res => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.dataset['pack'] = id;
    link.onload = () => res(link);
    link.onerror = () => { link.remove(); res(null); };
    link.href = packFile('pack.css', id);
    (sheets().at(-1) ?? document.head.lastElementChild)?.after(link); // after the app's own styles, as in boot.ts
  });
}

let asked = 0; // only the last of several quick choices counts
/** Puts the pack on: its styles first, so nothing shows without them, then all that follows. */
async function wear(id: string): Promise<boolean> {
  const turn = ++asked, link = await load(id);
  if (!link || turn !== asked) { link?.remove(); return false; }
  for (const l of sheets()) if (l !== link) l.remove();
  root().dataset['kodama'] = id;
  for (const l of document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]')) l.setAttribute('href', packFile(l.getAttribute('href')?.split('/').pop() ?? 'favicon.svg'));
  for (const i of document.querySelectorAll<HTMLImageElement>('img[data-pack-file]')) i.src = packFile(i.dataset['packFile'] ?? '');
  dispatchEvent(new Event('kodama'));
  return true;
}

/**
 * Change the look of this page and of every page after it: the stylesheet, the tab's icon, the header, her pictures, and
 * through the kodama event whatever else a page drew for the old one (the album its stubs). Resolves to whether the page
 * wears it; if its stylesheet can't be read, or another choice came after this one, all stays as it was.
 */
export async function setPack(id: string): Promise<boolean> {
  if (packOf(id).id !== id) return false; // not a pack
  if (id === root().dataset['kodama']) asked++; // back to the one on the page: a choice still loading no longer counts
  else if (!await wear(id)) return false;
  store.set(KEY, id === PACKS[0].id ? null : id);
  return true;
}

/** Once a page, from the header: a saved choice this version doesn't have (boot.ts can't know) becomes the first pack. */
export function knownPack(): void {
  const { kodama } = root().dataset;
  if (!kodama || kodama === pack().id) return;
  store.set(KEY, null);
  void wear(pack().id);
}
