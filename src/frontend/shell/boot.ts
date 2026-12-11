// Runs in <head> before the page paints, so the saved livery and light/dark mode show from the first frame.
// Not a module on purpose: modules wait for the page to load. Mode follows the system until you pick one.
// (TypeScript compiles it as a script, not a module: it has no imports or exports, and tsconfig's moduleDetection
// is "legacy", so it stays loadable from a plain <script src>.)
(function (d: HTMLElement) {
  const get = function (k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } };
  d.dataset['theme'] = get('animetro.theme') || 'last-train';
  d.dataset['mode'] = get('animetro.mode') || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  if (location.protocol === 'animetro:') d.dataset['app'] = ''; // the Mac app: its window buttons sit over the header
})(document.documentElement);
