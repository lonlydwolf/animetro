// Reads the share cards a page makes: what it hands the pack in use for each, and the words that are then drawn. Two
// packs draw the same card differently, so a test that wants to know what a card says reads it here.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Call before the page opens. */
export const watchCards = page => page.route('**/js/frontend/brand/cards/shadow-play.js*', route => route.fulfill({
  contentType: 'text/javascript',
  body: route.request().url().endsWith('?real') ? readFileSync(join(process.env.ANIMETRO_TEST_WEB, 'js/frontend/brand/cards/shadow-play.js')) : `
    import * as real from './shadow-play.js?real';
    export * from './shadow-play.js?real';
    const P = CanvasRenderingContext2D.prototype, fillText = P.fillText;
    const watch = card => async data => {
      const texts = [];
      P.fillText = function (t, x, y, ...rest) {
        const m = this.getTransform(), w = this.measureText(t).width, at = this.textAlign, left = at === 'right' ? x - w : at === 'center' ? x - w / 2 : x;
        texts.push({ t: String(t), left: m.transformPoint({ x: left, y }).x / 2, right: m.transformPoint({ x: left + w, y }).x / 2, y: m.transformPoint({ x: left, y }).y / 2 });
        return fillText.call(this, t, x, y, ...rest);
      };
      try { return await real[card](data); } finally { P.fillText = fillText; (window.__cards ??= []).push({ card, data: structuredClone(data), texts }); }
    };
    export const ticket = watch('ticket'), line = watch('line'), pass = watch('pass'), year = watch('year');`,
}));
/** The last card made: { card, data, texts: [{ t, left, right, y }] }: where each text starts and ends, in the drawing it is part of. */
export const lastCard = page => page.evaluate(() => window.__cards?.at(-1));
