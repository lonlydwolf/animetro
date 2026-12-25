// Drives the Mac app's own code without a window: builds macos/driver, starts it with a guard of its own, and turns
// steps ("click this", "wait for that") into what the page gets. Clicks and typing are events made inside the page, not
// real mouse or keyboard input, and nothing here falls back to controlling the desktop: what can't be done this way
// fails and says so.
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { startGuard } from '../support/guard.mjs';
import { pageShims, REFUSED } from '../support/page-shims.mjs';
import { NOW } from '../support/catalog.mjs';
import { redactText } from '../support/redact.mjs';
import { World } from '../support/world.mjs';
import { repo } from '../support/runs.mjs';

/**
 * The driver's binary for a run's copy of the Swift sources, built if there isn't one yet (about 8 s). Two builds at once
 * don't collide.
 */
export function buildDriver(env = process.env) {
  const sources = join(env.ANIMETRO_TEST_STAGE ?? repo, 'macos');
  const files = ['Animetro.swift', 'driver/main.swift'].map(f => join(sources, f));
  const swift = execFileSync('swiftc', ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const key = createHash('sha256').update(swift).update(process.arch).update(files.map(f => readFileSync(f, 'utf8')).join('\0')).digest('hex').slice(0, 16);
  const all = join(repo, 'build/mac-driver'), binary = join(all, `driver-${key}`);
  if (existsSync(binary)) return binary;
  mkdirSync(all, { recursive: true });
  const making = join(all, `making-${randomUUID()}`);
  try {
    execFileSync('swiftc', ['-D', 'ANIMETRO_TESTS', '-target', `${process.arch === 'arm64' ? 'arm64' : 'x86_64'}-apple-macos14`, ...files, '-o', making], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
  } catch (e) { throw new Error(`The Mac driver doesn't compile:\n${e.stderr}`, { cause: e }); }
  renameSync(making, binary);
  for (const old of readdirSync(all).filter(f => f.startsWith('driver-')).map(f => join(all, f)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs).slice(4)) rmSync(old, { force: true });
  return binary;
}

// Loaded is not ready: what each page shows once it has its data, or its reason for having none.
const READY = { index: 'html[data-ready]', pass: '#uname, .ic-who, #page .btn', sync: '#on, #off, #paused', rate: '.rate-card, .rate-done, .fy-hero', explore: '#results a, #results p', departures: '#rows > *' };

// Runs in the page. Finds exactly one visible element, the way a person would have to.
const FIND = `
  const shown = e => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const about = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + [...e.classList].map(c => '.' + c).join('') + ' "' + (e.innerText ?? '').trim().replace(/\\s+/g, ' ').slice(0, 40) + '"';
  const matches = () => [...document.querySelectorAll(selector)].filter(e => text == null || (e.innerText ?? e.value ?? '').replace(/\\s+/g, ' ').includes(text));
  const one = () => {
    const all = matches().filter(shown);
    if (nth != null) { if (!all[nth]) throw new Error('no visible match number ' + nth + ' for ' + selector + ' (there are ' + all.length + ')'); return all[nth]; }
    if (all.length !== 1) throw new Error((all.length ? all.length + ' visible elements match ' : matches().length ? 'only hidden elements match ' : 'nothing matches ') + selector + (text == null ? '' : ' with "' + text + '"') + (all.length ? ': ' + all.slice(0, 5).map(about).join(', ') + '. Add text or nth.' : ''));
    return all[0];
  };
`;

// WebKit may never answer a question put to a page that is just being replaced, though it answers the next one at once. So
// where the page may be on its way out, a question gets a moment, twice as long after each one that went unanswered (the
// machine may only be busy), and is then asked again.
const MOMENT = 1_000, LONGEST = 4_000;
class NoAnswer extends Error {}

export class Driver {
  events = []; // everything the app did outside its page, its console and its navigations, in order
  #answers = new Map(); #n = 0; #waiting = new Set(); #ended; #shots = 0;

  static async start({ web, out, world = new World(), env = process.env, binary = buildDriver(env) }) {
    const d = new Driver();
    d.world = world; d.out = out;
    d.guard = await startGuard({ web, world: () => world });
    d.tmp = join(out, `driver-${randomUUID().slice(0, 8)}`);
    mkdirSync(join(d.tmp, 'home'), { recursive: true });
    d.child = spawn(binary, [], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { PATH: env.PATH, TMPDIR: env.TMPDIR, CFFIXED_USER_HOME: join(d.tmp, 'home'), HOME: join(d.tmp, 'home'), LANG: 'en_US.UTF-8', TZ: 'UTC', ANIMETRO_TEST_RUN: env.ANIMETRO_TEST_RUN ?? '', ANIMETRO_WEB: web, ANIMETRO_DRIVER_GUARD: String(d.guard.port), ANIMETRO_DRIVER_SHIMS: pageShims({ now: NOW }), ANIMETRO_DRIVER_TMP: d.tmp },
    });
    let errors = '';
    d.child.stderr.on('data', b => { errors += b; });
    d.#ended = new Promise(resolve => { d.child.on('exit', (code, signal) => { d.ended = `The driver ended (${signal ?? code}). ${errors.trim()}`; for (const { reject } of d.#answers.values()) reject(new Error(d.ended)); d.#answers.clear(); d.#notify(); resolve(); }); });
    createInterface({ input: d.child.stdout }).on('line', l => {
      let m; try { m = JSON.parse(l); } catch { return; }
      if (m.event) { d.events.push({ at: Date.now(), ...m }); d.#notify(); return; }
      const a = d.#answers.get(m.id); d.#answers.delete(m.id);
      if (m.error !== undefined) a?.reject(new Error(m.error)); else a?.resolve(m.result);
    });
    try { await d.event('ready', () => true, 15_000); } catch (e) { await d.close(); throw e; }
    d.clipboard = (await d.status()).clipboard;
    return d;
  }
  #notify() { for (const w of [...this.#waiting]) w(); }
  /** One command to the Swift side (see main.swift). */
  send(what, args = {}, limit = 20_000) {
    if (this.ended) return Promise.reject(new Error(this.ended));
    const id = ++this.#n;
    return new Promise((resolve, reject) => {
      const late = setTimeout(() => { this.#answers.delete(id); reject(new NoAnswer(`no answer to "${what}" within ${limit / 1000} s`)); }, limit);
      this.#answers.set(id, { resolve: r => { clearTimeout(late); resolve(r); }, reject: e => { clearTimeout(late); reject(e); } });
      this.child.stdin.write(`${JSON.stringify({ id, do: what, ...args })}\n`);
    });
  }
  js(code, args = {}, limit) { return this.send('js', { code, args }, limit); }
  status() { return this.send('status'); }

  /** The first event of a kind that `match` accepts, from `since` on (a position in events), waiting for it if need be. */
  event(kind, match = () => true, timeout = 5_000, since = 0) {
    return new Promise((resolve, reject) => {
      const look = () => {
        const e = this.events.slice(since).find(x => x.event === kind && match(x));
        if (e || this.ended) { clearTimeout(timer); this.#waiting.delete(look); if (e) resolve(e); else reject(new Error(this.ended)); }
      };
      const timer = setTimeout(() => { this.#waiting.delete(look); reject(new Error(`no "${kind}" within ${timeout} ms`)); }, timeout);
      this.#waiting.add(look);
      look();
    });
  }
  /** Asks until the answer is true, or the time is up. check(limit): one question, which may take that long. */
  async #until(check, what, timeout = 8_000) {
    const end = Date.now() + timeout;
    for (let last = '', inRow = 0, unanswered = 0; ;) {
      const moment = Math.min(MOMENT * 2 ** inRow, LONGEST), limit = timeout ? Math.max(50, Math.min(moment, end - Date.now())) : moment;
      const r = await check(limit).catch(e => { if (this.ended) throw e; return e; });
      if (r === true) return;
      if (r instanceof NoAnswer) { inRow++; unanswered++; } else { inRow = 0; if (r) last = r.message ?? r; }
      if (Date.now() >= end) throw new Error([`${what} not within ${timeout} ms`, last, unanswered && `${unanswered} question(s) to the page went unanswered`].filter(Boolean).join(': '));
      await new Promise(x => { setTimeout(x, 60); });
    }
  }

  /** Opens one of the app's pages ('pass.html', 'line.html?id=9101'), first logging in as an account if `as` is given. */
  async open(page, { as, settings = {}, timeout = 20_000 } = {}) {
    if (!/^[\w-]+\.html([?#].*)?$/.test(page)) throw new Error(`open takes one of the app's pages, such as "pass.html", not "${page}"`);
    if (as !== undefined) {
      const u = this.world.accounts[as];
      if (!u && as !== 'guest') throw new Error(`no account "${as}": guest, ${Object.keys(this.world.accounts).join(', ')}`);
      await this.#load('packs/shadow-play/favicon.svg', null, timeout);
      await this.js('localStorage.clear(); sessionStorage.clear(); for (const [k, v] of Object.entries(items)) localStorage.setItem(k, v);', { items: { 'animetro.sound': '0', ...(u?.token ? { 'animetro.token': u.token } : u ? { 'animetro.user': u.name } : {}), ...settings } });
    }
    await this.#load(page, READY[page.match(/^([\w-]+)\.html/)[1]] ?? null, timeout);
    return this.where();
  }
  async #load(page, selector, timeout) {
    const path = `/${page.match(/^[^?#]+/)[0]}`;
    await this.js('window.__left = true; return 1', {}, 2 * MOMENT).catch(() => {}); // the page being left, so it isn't taken for the new one
    await this.send('load', { url: `animetro://app/${page}` });
    await this.#until(limit => this.#ready(path, selector, limit), `animetro://app/${page} was ready`, timeout);
  }
  /**
   * true, or what the page still lacks. It only looks at how things are now: waiting inside the page (for
   * document.fonts.ready, say) would be one more question that may never be answered.
   */
  #ready(path, selector, limit) {
    return this.js(`const vis = e => e.getClientRects().length > 0;
      if (window.__left === true) return 'still on the page before';
      return [
        location.pathname !== path && 'at ' + location.pathname,
        document.readyState !== 'complete' && 'the document is ' + document.readyState,
        [...document.querySelectorAll('.loading')].some(vis) && 'it says it is loading',
        selector && !document.querySelector(selector) && 'nothing matches ' + selector,
        document.fonts.status !== 'loaded' && 'fonts are ' + document.fonts.status,
      ].filter(Boolean).join(', ') || true;`, { path, selector }, limit);
  }
  where() { return this.js('return { url: location.href.split("#")[0], title: document.title, text: (document.querySelector("main")?.innerText ?? "").trim().replace(/\\s+/g, " ").slice(0, 400) }'); }

  inspect(selector, { text = null, nth = null, limit = 20 } = {}) {
    return this.js(`${FIND}
      const all = nth == null ? matches() : [one()];
      return { count: all.length, elements: all.slice(0, limit).map(e => { const r = e.getBoundingClientRect(); return { tag: e.tagName.toLowerCase(), attributes: Object.fromEntries([...e.attributes].map(a => [a.name, a.value.slice(0, 200)])), text: (e.innerText ?? '').trim().replace(/\\s+/g, ' ').slice(0, 300), visible: shown(e), enabled: !e.disabled, ...(e.value !== undefined && { value: e.value }), box: [r.x, r.y, r.width, r.height].map(Math.round) }; }) };`, { selector, text, nth, limit });
  }
  /** Waits for a visible match (or, with gone: true, for there to be none), or for text anywhere in the page. */
  async wait({ selector = null, text = null, gone = false, timeout = 8_000 }) {
    if (!selector && !text) throw new Error('wait needs a selector or a text');
    await this.#until(limit => this.js(`${FIND} return selector ? matches().some(shown) !== gone : document.body.innerText.includes(text) !== gone`, { selector, text, gone, nth: null }, limit), `${selector ?? ''}${text ? ` "${text}"` : ''}${gone ? ' gone' : ''}`, timeout);
  }
  async click(selector, { text = null, nth = null } = {}) {
    await this.js(`${FIND}
      const e = one();
      if (e.matches('select, option')) throw new Error('a menu opens in a window of its own: use "select" instead');
      if (e.matches('input[type=file]')) throw new Error('unsupported: choosing a file needs the real app');
      if (e.disabled || e.closest('[inert]')) throw new Error(about(e) + ' is disabled');
      e.scrollIntoView({ block: 'center', behavior: 'instant' });
      const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, top = document.elementFromPoint(x, y);
      if (!top || !(e.contains(top) || top.contains(e))) throw new Error(about(e) + ' is covered by ' + (top ? about(top) : 'nothing (outside the page)'));
      const on = top.contains(e) ? e : top, at = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0, detail: 1, view: window };
      on.dispatchEvent(new PointerEvent('pointerdown', { ...at, pointerId: 1, isPrimary: true, buttons: 1 }));
      if (on.dispatchEvent(new MouseEvent('mousedown', { ...at, buttons: 1 }))) (e.matches('button, a[href], input, textarea, [tabindex]') ? e : document.body).focus?.({ preventScroll: true });
      on.dispatchEvent(new PointerEvent('pointerup', { ...at, pointerId: 1, isPrimary: true }));
      on.dispatchEvent(new MouseEvent('mouseup', at));
      setTimeout(() => (on.click ? on : e).click()); // (an SVG has no click()) after this answer, as the click may leave the page
      return true;`, { selector, text, nth });
    await this.js('return new Promise(r => setTimeout(r, 20, 1))', {}, MOMENT).catch(() => {}); // the click may have left the page
  }
  async type(selector, value, { nth = null, submit = false } = {}) {
    if (typeof value !== 'string') throw new Error('type needs a text');
    await this.js(`${FIND}
      const e = one();
      if (!e.matches('input:not([type=file], [type=checkbox], [type=radio], [type=range], [type=submit], [type=button]), textarea')) throw new Error('unsupported: ' + about(e) + " isn't a text field");
      if (e.disabled || e.readOnly) throw new Error(about(e) + ' cannot be typed in');
      e.focus();
      const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set;
      set.call(e, '');
      for (const c of value) {
        e.dispatchEvent(new KeyboardEvent('keydown', { key: c, bubbles: true, cancelable: true }));
        set.call(e, e.value + c);
        e.dispatchEvent(new InputEvent('input', { data: c, inputType: 'insertText', bubbles: true }));
        e.dispatchEvent(new KeyboardEvent('keyup', { key: c, bubbles: true }));
      }
      if (!value) e.dispatchEvent(new InputEvent('input', { inputType: 'deleteContentBackward', bubbles: true }));
      e.dispatchEvent(new Event('change', { bubbles: true }));
      if (submit) { if (!e.form) throw new Error(about(e) + ' is in no form to submit'); const f = e.form; setTimeout(() => f.requestSubmit()); }
      return true;`, { selector, text: null, nth, value, submit });
  }
  select(selector, value, { nth = null } = {}) {
    return this.js(`${FIND}
      const e = one();
      if (!e.matches('select')) throw new Error(about(e) + " isn't a menu");
      const o = [...e.options].find(x => x.value === value || x.label === value);
      if (!o || o.disabled) throw new Error('no choice "' + value + '" in ' + about(e) + ': ' + [...e.options].map(x => x.label).join(', '));
      e.value = o.value;
      for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true }));
      return true;`, { selector, text: null, nth, value });
  }
  /** A key for the page ('9', 'Escape', 'Enter'). The Mac app's menu shortcuts are not the page's, so they don't work here. */
  async press(key, { meta = false, shift = false, alt = false, ctrl = false } = {}) {
    if (meta && '=+-0hf[]rmwq'.includes(key.toLowerCase())) throw new Error(`unsupported: ⌘${key} belongs to the app's menu, which needs the real app`);
    await this.js(`const e = document.activeElement ?? document.body, o = { key, metaKey: meta, shiftKey: shift, altKey: alt, ctrlKey: ctrl, bubbles: true, cancelable: true };
      const go = e.dispatchEvent(new KeyboardEvent('keydown', o));
      if (go && !meta && !ctrl && (key === 'Enter' || key === ' ') && e.matches('button, a[href], summary')) setTimeout(() => e.click());
      else if (go && key === 'Enter' && e.matches('input') && e.form) setTimeout(() => e.form.requestSubmit());
      else if (go && key === 'Tab') throw new Error('unsupported: moving the focus with Tab needs the real app');
      e.dispatchEvent(new KeyboardEvent('keyup', o));
      return true;`, { key, meta, shift, alt, ctrl });
  }
  scroll({ selector = null, y = null, nth = null } = {}) {
    return this.js(`${FIND} if (selector) one().scrollIntoView({ block: 'center', behavior: 'instant' }); else scrollTo({ top: y === 'end' ? document.documentElement.scrollHeight : Number(y), behavior: 'instant' }); return Math.round(scrollY);`, { selector, text: null, nth, y: y ?? 0 });
  }
  /** Draws the page as it is and saves it as a PNG. Drawing also lets WebKit run what waits for one, such as lazy pictures. */
  async snapshot(name = `snapshot-${++this.#shots}`) {
    if (!/^[\w-]+$/.test(name)) throw new Error('a snapshot name is letters, digits, - and _');
    const file = join(this.out, `${name}.png`);
    await this.send('snapshot', { file });
    await this.js('return Promise.race([Promise.all([...document.images].filter(i => !i.complete && i.getBoundingClientRect().top < innerHeight).map(i => i.decode().catch(() => {}))).then(() => 1), new Promise(r => setTimeout(r, 1500, 0))])');
    return this.send('snapshot', { file });
  }
  resize(width, height) { return this.send('resize', { width, height }); }

  /**
   * What AniList sends back after a login, arriving as it does in the app: a navigation of its window to animetro://auth.
   * state: 'match' (the one this page's login made), or any other text.
   */
  async callback({ as = 'rider', state = 'match' } = {}) {
    const u = this.world.accounts[as];
    if (!u?.token) throw new Error(`"${as}" can't log in`);
    const real = state === 'match' ? await this.js("return localStorage.getItem('animetro.loginState')") : state;
    if (!real) throw new Error('no login was started on this page: click "Log in with AniList" first');
    await this.send('load', { url: `animetro://auth#${new URLSearchParams({ access_token: u.token, token_type: 'Bearer', expires_in: '31536000', state: real })}` });
  }

  get network() {
    const count = {};
    for (const e of this.guard.log) if (e.kind !== 'app') (count[e.service] ??= { mocked: 0, blocked: 0, live: 0 })[e.kind]++;
    if (this.refused.length) (count.unknown ??= { mocked: 0, blocked: 0, live: 0 }).blocked += this.refused.length;
    return count;
  }
  /** What was stopped before it got to the guard: addresses on this machine, and what the page shims turned off. */
  get refused() {
    return this.events.flatMap(e => {
      if (e.event === 'refused') return [{ url: redactText(e.url), reason: `refused by ${e.by}` }];
      const what = e.event === 'console' && e.text?.match(REFUSED)?.[1];
      return what ? [{ url: what, reason: 'off in the tests' }] : [];
    });
  }
  get problems() {
    return [...this.guard.blocked.map(e => `blocked ${e.url}: ${e.reason}`), ...this.refused.map(e => `blocked ${e.url}: ${e.reason}`),
      ...this.events.filter(e => e.event === 'crash' || e.event === 'dialog' || (e.event === 'console' && ['page error', 'csp'].includes(e.type))).map(e => redactText(`${e.type ?? e.event}: ${e.text ?? e.message ?? ''}`))];
  }
  /** Lets go of every answer held back and waits for what the page makes of them, so that events and network are complete. */
  async drain() {
    this.world.end();
    for (let i = 0; i < 2; i++) { // an answer can make the page ask once more
      await this.guard.idle();
      if (!this.ended) await Promise.race([this.js('return new Promise(r => setTimeout(r, 50, 1))').catch(() => {}), new Promise(r => { setTimeout(r, 1_000); })]);
    }
    await this.guard.idle();
  }
  /** Ends the program and checks that it left the desktop alone. Safe to call again. */
  async close() {
    await this.drain();
    let after;
    if (!this.ended) {
      after = await Promise.race([this.status().catch(() => null), new Promise(r => { setTimeout(r, 2_000, null); })]);
      this.child.stdin.end();
      const late = setTimeout(() => this.child.kill('SIGKILL'), 3_000);
      await this.#ended;
      clearTimeout(late);
    }
    await this.guard.close();
    return after;
  }
}
