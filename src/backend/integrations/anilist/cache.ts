// Answers kept for a few minutes in this tab. Nothing here asks AniList.

// Same question within 5 minutes in this tab = same answer, no request. Lives in sessionStorage,
// so it's gone when the tab closes. A list change (mutation) wipes only the answers it can have changed:
// those are stored under PREFIX + 'p.' (see LIST_BOUND), so public lookups like crawls and media pages survive.
const TTL = 5 * 60_000;
export const PREFIX = 'animetro.q.';
export const digest = (str: string): string => { let h = 5381; for (let i = 0; i < str.length; i++) h = (h * 33) ^ str.charCodeAt(i); return (h >>> 0).toString(36); };
interface Cached { t: number; d: unknown }
export const cache = {
  get(k: string): unknown {
    try {
      const v = JSON.parse(sessionStorage.getItem(PREFIX + k) ?? 'null') as Cached | null;
      return v && Date.now() - v.t < TTL ? v.d : null;
    } catch { return null; }
  },
  set(k: string, d: unknown): void {
    const v = JSON.stringify({ t: Date.now(), d });
    if (v.length > 1_000_000) return; // huge lists aren't worth the space
    try { sessionStorage.setItem(PREFIX + k, v); } catch { cache.clear(); try { sessionStorage.setItem(PREFIX + k, v); } catch {} }
  },
  clear(prefix = PREFIX): void { try { for (let i = sessionStorage.length; i--;) { const k = sessionStorage.key(i); if (k?.startsWith(prefix)) sessionStorage.removeItem(k); } } catch {} },
};
