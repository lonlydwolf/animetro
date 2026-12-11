// Save image through the platform action, in Node with a stand-in window: the Mac app gets a message its Swift
// side accepts (a PNG, as base64, under a sane name), and a browser gets a download of the very same bytes.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import { saveImage, saveImageLabel } from '../../web/js/platform/save-image.js';

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]; // what macos/Animetro.swift checks the data starts with
// a "PNG" big enough to cross the base64 encoder's 32 KB slices, with every byte value in it
const bytes = Uint8Array.from({ length: 200_000 }, (_, i) => (i < PNG.length ? PNG[i] : (i * 7919) % 256));
const image = () => new Blob([bytes], { type: 'image/png' });

let posted, links;
const mac = () => ({ webkit: { messageHandlers: { animetro: { postMessage: m => posted.push(structuredClone(m)) } } } });
// just enough of a page for a download link
const page = () => ({
  createElement: tag => ({ tag, clicked: 0, click() { this.clicked++; this.inPage = links.includes(this); }, remove() { links.splice(links.indexOf(this), 1); } }),
  body: { append: el => links.push(el) },
});
beforeEach(() => { posted = []; links = []; globalThis.window = {}; globalThis.document = page(); });

test('in the Mac app: the picture goes to the native Save dialog as a PNG the app accepts', async () => {
  globalThis.window = mac();
  assert.equal(saveImageLabel(), 'Save image…', 'the … says a dialog comes next');
  await saveImage(image(), 'Rider-animetro-pass.png');
  assert.equal(posted.length, 1);
  const [m] = posted;
  assert.deepEqual(Object.keys(m).sort(), ['data', 'name', 'type']);
  assert.equal(m.type, 'save');
  assert.equal(m.name, 'Rider-animetro-pass.png');
  // the same checks the Swift side makes before it opens the panel
  assert.ok(m.name.length >= 1 && m.name.length <= 255);
  assert.ok(Buffer.byteLength(m.data) <= 16 << 20);
  const back = Buffer.from(m.data, 'base64');
  assert.deepEqual([...back.subarray(0, 8)], PNG, 'starts with the PNG signature');
  assert.ok(back.equals(Buffer.from(bytes)), 'every byte arrives unchanged');
  assert.equal(links.length, 0, 'no download link in the app');
});

test('in a browser: a download of the same picture, started inside the click', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  assert.equal(saveImageLabel(), 'Save image');
  let a;
  globalThis.document.body.append = el => { a = el; links.push(el); };
  const done = saveImage(image(), 'Rider-animetro-pass.png');
  // a browser only allows a download during the rider's click, so the link is clicked before saveImage returns
  assert.equal(a?.clicked, 1, 'clicked synchronously');
  assert.ok(a.inPage, 'the link was in the page when clicked');
  assert.equal(links.length, 0, 'and is gone again');
  await done;
  assert.equal(a.tag, 'a');
  assert.equal(a.download, 'Rider-animetro-pass.png');
  const blob = resolveObjectURL(a.href);
  assert.ok(blob, 'the link points at the picture');
  assert.ok(Buffer.from(await blob.arrayBuffer()).equals(Buffer.from(bytes)));
  assert.equal(posted.length, 0, 'nothing is sent anywhere');
  // the address outlives the download's start, then is released
  t.mock.timers.tick(59_000);
  assert.ok(resolveObjectURL(a.href), 'still there after 59 s');
  t.mock.timers.tick(1_000);
  assert.equal(resolveObjectURL(a.href), undefined, 'released after a minute');
});
