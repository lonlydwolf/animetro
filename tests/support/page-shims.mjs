// Runs in a test page before any of its scripts (Playwright's init script, the Mac driver's user script). It takes away
// what could reach past the guard or the page: peer connections (they ignore a proxy), the real clipboard, the sound
// card. window.__test is where a test reads what was recorded instead. What it refuses is also said on the console, where
// both drivers listen for it (REFUSED), so that it fails the test and is counted even if the page caught the error.
export const REFUSED = /^Blocked by the test guard: (.+?) is off/;
function shims({ seed, now }) {
  if (window.__test) return;
  const seen = { clipboard: [], refused: [], shared: [], played: [] };
  const refuse = (what, why) => { const said = `Blocked by the test guard: ${what} is off in Animetro's tests${why}`; seen.refused.push(what); console.error(said); return new Error(said); };
  Object.defineProperty(window, '__test', { value: seen });
  for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'WebTransport']) {
    if (name in window) Object.defineProperty(window, name, { value: class { constructor() { throw refuse(name, ': it would bypass the guard.'); } } });
  }
  const clipboard = {
    writeText: async text => { seen.clipboard.push({ type: 'text/plain', text: String(text) }); },
    write: async items => { for (const item of items) for (const type of item.types) seen.clipboard.push({ type, size: (await item.getType(type)).size }); },
    readText: async () => { throw new Error("The real clipboard is not available to Animetro's tests."); },
  };
  if (navigator.clipboard) Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => clipboard, configurable: true });
  Document.prototype.execCommand = command => { refuse(`execCommand ${command}`, '.'); return false; };
  if (navigator.share) Object.defineProperty(Navigator.prototype, 'share', { value: async data => { seen.shared.push(Object.keys(data)); }, configurable: true });

  // Everything a page plays goes nowhere: media elements are muted before they start, Web Audio ends in a dead end.
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { this.muted = true; this.addEventListener('playing', () => seen.played.push(this.currentSrc), { once: true }); return play.call(this); };
  for (const name of ['AudioContext', 'webkitAudioContext']) {
    const Real = window[name];
    if (!Real || Real.__silent) continue;
    const real = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'destination');
    Object.defineProperty(Real.prototype, 'destination', { configurable: true, get() {
      if (!this.__end) { this.__end = this.createGain(); this.__end.gain.value = 0; this.__end.connect(real.get.call(this)); }
      return this.__end;
    } });
    Real.__silent = true;
  }

  // the same "random" choices on every run (crypto.getRandomValues, which makes login states, stays real)
  let a = seed >>> 0;
  Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  // where there's no Playwright clock (the Mac driver), the page's date starts at the fixtures' moment and runs on
  if (now) {
    const Real = Date, shift = now - Real.now();
    const Shifted = function (...args) { return new.target ? Reflect.construct(Real, args.length ? args : [Real.now() + shift], new.target) : new Real(Real.now() + shift).toString(); };
    Shifted.prototype = Real.prototype; Shifted.UTC = Real.UTC; Shifted.parse = Real.parse; Shifted.now = () => Real.now() + shift;
    Object.defineProperty(Real.prototype, 'constructor', { value: Shifted, writable: true, configurable: true });
    window.Date = Shifted;
  }
}
export const pageShims = ({ seed = 1, now = 0 } = {}) => `(${shims})(${JSON.stringify({ seed, now })});`;
