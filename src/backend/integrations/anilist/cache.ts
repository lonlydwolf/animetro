// Answers kept for a few minutes in this tab. Nothing here asks AniList.

// Same question within 5 minutes in this tab = same answer, no request. Lives in sessionStorage,
// so it's gone when the tab closes. A list change (mutation) wipes only the answers it can have changed:
// those are stored under PREFIX + 'p.' (see LIST_BOUND), so public lookups like crawls and media pages survive.
// Per tab only: a save made in another tab, another app or on AniList's site wipes nothing here, so this tab can show
// what it read before that save until those 5 minutes end. Status, progress and + Planning saves don't rely on it: each
// checks your list fresh first.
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

// Saves sent from this tab, so a late answer about your list can't be kept as new (see gql()). A save is uncertain from
// the moment it leaves: AniList may run it whether or not its answer ever arrives or can be read. So what's kept about
// your list is wiped as it goes out, and an answer about your list is kept only if no save went out, finished or was
// still on its way at any point between that question leaving and its answer arriving: such an answer may be from
// before the save. Nothing else can put an answer about your list back while a save is on its way, so there's nothing
// more to wipe once it ends, however it ends. The count lives in this page's memory: a reload starts it over, with the
// list answers already wiped, but an answer read right after a reload may still be from before a save AniList had not
// run yet.
let sending = 0, sends = 0;
export const saves = {
  /** A save is about to go out. */
  sent(): void { sending++; sends++; cache.clear(PREFIX + 'p.'); },
  /** That save's request is over: answered, refused, cut off or failed. */
  ended(): void { sending--; sends++; },
  /** Taken as a question leaves; hand it to quiet() when its answer arrives. */
  mark: (): number => sends,
  /** No save went out or ended since mark, and none is on its way now. */
  quiet: (mark: number): boolean => sending === 0 && sends === mark,
};
