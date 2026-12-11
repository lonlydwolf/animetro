// What this browser (or the Mac app's web view) keeps for Animetro. Storage can be refused (private windows, blocked
// cookies): reading then gives null and writing does nothing, and the app carries on.
export const store = {
  get: (k: string, s: Storage = localStorage): string | null => { try { return s.getItem(k); } catch { return null; } },
  set: (k: string, v: string | null | undefined, s: Storage = localStorage): void => { try { if (v == null) s.removeItem(k); else s.setItem(k, v); } catch {} },
};
