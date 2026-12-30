// What this browser (or the Mac app's web view) keeps for Animetro. Storage can be refused (private windows, blocked
// cookies): reading then gives null and writing does nothing, and the app carries on. Reading window.localStorage or
// window.sessionStorage can itself throw then, so both are only read inside a try: pass sessionStorage as a function.
export const store = {
  get: (k: string, area: () => Storage = () => localStorage): string | null => { try { return area().getItem(k); } catch { return null; } },
  set: (k: string, v: string | null | undefined, area: () => Storage = () => localStorage): void => { try { if (v == null) area().removeItem(k); else area().setItem(k, v); } catch {} },
};
/** Whether a storage event is about localStorage. While it's refused, none is. */
export const isLocal = (e: StorageEvent): boolean => { try { return e.storageArea === localStorage; } catch { return false; } };
