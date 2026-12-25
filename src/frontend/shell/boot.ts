// Runs in <head> before the page paints, so the saved livery, light/dark mode and Kodama pack show from the first frame.
// Not a module on purpose: modules wait for the page to load. Mode follows the system until you pick one.
// (TypeScript compiles it as a script, not a module: it has no imports or exports, and tsconfig's moduleDetection
// is "legacy", so it stays loadable from a plain <script src>.)
(function (d: HTMLElement) {
  const get = function (k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } };
  d.dataset['theme'] = get('animetro.theme') || 'last-train';
  d.dataset['mode'] = get('animetro.mode') || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  // The pack's styles are written, not appended: the page then waits for them before it paints, as for its own. Any name a
  // folder could have is taken as it is; the header checks that this version has that pack (brand/kodama.ts).
  const saved = get('animetro.kodama') || '', pack = /^[a-z]+(-[a-z]+)*$/.test(saved) ? saved : 'shadow-play';
  d.dataset['kodama'] = pack;
  document.write(`<link rel="stylesheet" href="packs/${pack}/pack.css" data-pack="${pack}">`);
  document.querySelectorAll('link[rel="icon"]').forEach(function (l) { l.setAttribute('href', (l.getAttribute('href') || '').replace('shadow-play', pack)); });
  // Her picture takes the train's place where a page says who sees it: anyone, a rider, or only a rider who logged in. Anybody
  // else is about to be asked to connect, and she isn't on those screens. Done as the page is read, so it never jumps.
  const login = !!get('animetro.token'), waits = { anyone: true, rider: login || !!get('animetro.user'), login };
  const reading = new MutationObserver(function () {
    const train = document.querySelector('.loading[data-wait] .train');
    if (!train) return;
    reading.disconnect();
    const who = train.closest<HTMLElement>('.loading')?.dataset['wait'];
    if (who && waits[who as keyof typeof waits]) train.outerHTML = `<img class="kodama-art kodama-loading" src="packs/${pack}/pose-loading.webp" data-pack-file="pose-loading.webp" alt="" draggable="false">`;
  });
  reading.observe(d, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', function () { reading.disconnect(); });
  if (location.protocol === 'animetro:') d.dataset['app'] = ''; // the Mac app: its window buttons sit over the header
})(document.documentElement);
