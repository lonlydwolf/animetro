// Makes the PNG of a share card (share.ts), in a worker: on a page, Chromium does it only while the page is idle. Gets
// the card's pixels and answers with the picture, or null in a browser that can't do this here. No import or export:
// it is loaded as a plain script.
addEventListener('message', (e: MessageEvent<ImageBitmap>) => {
  void (async () => {
    const card = new OffscreenCanvas(e.data.width, e.data.height), g = card.getContext('2d');
    if (!g) return null; // it would be an empty picture
    g.drawImage(e.data, 0, 0);
    return card.convertToBlob({ type: 'image/png' });
  })().catch(() => null).then(png => postMessage(png));
});
