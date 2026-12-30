// Share cards: a watch-order line, your pass, a ticket stub or your year as a 1200x675 image you can save, copy or share.
// The pack in use draws them (src/frontend/brand/cards/<id>.ts); this asks it, and shows the picture.
import { safeFilename } from '../shell/escape.js';
import { toast } from '../shell/messages.js';
import { saveImage, saveImageLabel } from '../../platform/save-image.js';
import { cards } from '../brand/kodama.js';
import type { LineCardData, PassCardData, StubCardData, YearCardData } from '../brand/cards/types.js';

type Card = Promise<HTMLCanvasElement>;
export const lineCard = async (l: LineCardData): Card => (await cards()).line(l);
export const passCard = async (p: PassCardData): Card => (await cards()).pass(p);
export const stubCard = async (s: StubCardData): Card => (await cards()).ticket(s);
export const yearCard = async (y: YearCardData): Card => (await cards()).year(y);

// ---- the picture ------------------------------------------------------------
// In a worker (png-worker.ts), so a busy page neither waits for it nor is held up by it: canvas.toBlob() can take almost
// 7 seconds on one in Chromium. The page makes it itself where the worker can't.
async function png(card: HTMLCanvasElement): Promise<Blob | null> {
  let worker: Worker | undefined;
  try {
    const pixels = await createImageBitmap(card), w = worker = new Worker(new URL('./png-worker.js', import.meta.url));
    const made = await new Promise<Blob | null>((done, failed) => {
      w.onmessage = (e: MessageEvent<Blob | null>) => done(e.data);
      w.onerror = () => failed(new Error('no worker'));
      w.postMessage(pixels, [pixels]);
    });
    if (made) return made;
  } catch {} finally { worker?.terminate(); }
  return new Promise(done => card.toBlob(done, 'image/png'));
}

// ---- show it ----------------------------------------------------------------
export async function showCard(make: () => Promise<HTMLCanvasElement>, name: string): Promise<void> {
  const filename = safeFilename(name);
  toast('Drawing your card…');
  let c: HTMLCanvasElement;
  try { c = await make(); } catch (e) { toast(`Couldn't draw the card: ${e instanceof Error ? e.message : String(e)}`); return; }
  const blob = await png(c);
  if (!blob) { toast("Couldn't save the card in this browser."); return; }
  const url = URL.createObjectURL(blob), file = new File([blob], filename, { type: 'image/png' });
  const d = document.createElement('dialog');
  d.className = 'gate share-dialog';
  d.innerHTML = `<form method="dialog">
    <img src="${url}" alt="Share card preview">
    <div class="gate-actions">
      <button class="btn ghost" value="close">Close</button>
      ${navigator.clipboard && 'ClipboardItem' in window ? '<button class="btn ghost" type="button" data-copy>Copy image</button>' : ''}
      ${navigator.canShare?.({ files: [file] }) ? '<button class="btn ghost" type="button" data-share>Share…</button>' : ''}
      <button class="btn" type="button" data-save>${saveImageLabel()}</button>
    </div></form>`;
  document.body.append(d);
  d.addEventListener('close', () => { URL.revokeObjectURL(url); d.remove(); });
  d.querySelector('[data-copy]')?.addEventListener('click', () =>
    void navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(() => toast('Image copied.'), () => toast("Couldn't copy. Save it instead.")));
  d.querySelector('[data-share]')?.addEventListener('click', () => void navigator.share({ files: [file] }).catch(() => {}));
  // a download in a browser, the Save dialog in the Mac app (src/platform/save-image.ts)
  d.querySelector('[data-save]')?.addEventListener('click', () => void saveImage(blob, filename).catch(() => toast("Couldn't save the image.")));
  d.showModal();
}
