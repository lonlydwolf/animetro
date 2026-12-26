// A tiny stand-in browser for the page scripts' paging tests (history.js, explore.js). Import it before any
// app module: it swaps gql.js, the account and my-list.js for stubs that ask globalThis.__gql / __listStatus, and gives
// the scripts just enough DOM to run. Uses module.registerHooks (Node 22.15+); `supported` says if it is there.
import './setup.mjs';
import * as mod from 'node:module';

export const supported = typeof mod.registerHooks === 'function';

const GQL = `
export const gql = (...a) => globalThis.__gql(...a);
export class RateLimited extends Error {}
export class AniListError extends Error {}
export class NotSent extends Error {}`;
const ACCOUNT = `
export const me = async () => globalThis.__me;
export const identity = () => undefined;
export const token = () => null;
export class UnknownUser extends Error {}`;
const MY_LIST = `
export const listStatus = ids => globalThis.__listStatus(ids);
export const seenIds = async () => [];
export const myList = async () => new Map();`;
const THEMES = 'export const mode = () => "dark", setMode = () => {}, tellApp = () => {};';
const asUrl = src => `data:text/javascript,${encodeURIComponent(src)}`;

if (supported) {
  mod.registerHooks({
    resolve(spec, ctx, next) {
      if (/(^|\/)gql\.js$/.test(spec)) return { url: asUrl(GQL), shortCircuit: true };
      if (/(^|\/)account\/index\.js$/.test(spec)) return { url: asUrl(ACCOUNT), shortCircuit: true };
      if (/(^|\/)my-list\.js$/.test(spec)) return { url: asUrl(MY_LIST), shortCircuit: true };
      if (/(^|\/)themes\.js$/.test(spec)) return { url: asUrl(THEMES), shortCircuit: true };
      return next(spec, ctx);
    },
  });
}

class El {
  constructor() {
    Object.assign(this, { innerHTML: '', textContent: '', className: '', style: {}, disabled: false, hidden: false, elements: {}, dataset: {} });
    this.classList = { add() {}, remove() {}, toggle() {} };
  }
  addEventListener() {}
  setAttribute() {}
  getAttribute() { return ''; }
  insertAdjacentHTML(_, html) { this.innerHTML += html; }
  prepend() {}
  append() {}
  after() {}
  reset() {}
  querySelector(s) { return document.querySelector(s); }
  querySelectorAll() { return []; }
}

const els = new Map();
globalThis.document = {
  // every id the scripts ask for exists; the toast only once toast() has made it
  querySelector: s => { if (!els.has(s) && s !== '.toast') els.set(s, new El()); return els.get(s) ?? null; },
  documentElement: new El(),
  createElement: () => new El(),
  body: Object.assign(new El(), { append: e => e.className === 'toast' && els.set('.toast', e) }),
};
globalThis.addEventListener = () => {};
globalThis.history = { replaceState() {} };
globalThis.IntersectionObserver = class { observe() {} };
globalThis.FormData = class { get() { return null; } getAll() { return []; } };

export const $ = s => document.querySelector(s);
export const toastText = () => $('.toast')?.textContent ?? '';
// let pending promise chains (and the scripts' awaits) run to the end
export const settle = async () => { for (let i = 0; i < 10; i++) await new Promise(r => setTimeout(r, 0)); };
export const deferred = () => { let resolve, reject; const p = new Promise((a, b) => { resolve = a; reject = b; }); return { p, resolve, reject }; };
