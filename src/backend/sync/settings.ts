// Backup sync's switch, your Simkl client ID and your Simkl login, as this browser keeps them. Off unless switched on
// (My pass > Backup sync); turning it off forgets the rest. Nothing here talks to Simkl.

// What Simkl's OAuth sends for a login, and what is kept of it.
export interface TokenAnswer { access_token: string; refresh_token?: string; expires_in: number }
export interface Tokens { access: string; refresh?: string; expires: number }

export const KEY = { on: 'animetro.sync', client: 'animetro.simkl.client', token: 'animetro.simkl.token', wrote: 'animetro.simkl.lastWrite' };
export const get = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
export const put = (k: string, v: string | null | undefined): void => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch {} };

export const syncOn = () => get(KEY.on) === '1';
export function setSyncOn(on: boolean): void {
  put(KEY.on, on ? '1' : null);
  if (!on) [KEY.client, KEY.token].forEach(k => put(k, null)); // turning it off forgets everything
}
export const simklClient = () => get(KEY.client) || '';
export const setSimklClient = (id: string): void => put(KEY.client, id.trim() || null);
export const tokens = (): Tokens | null => { try { return JSON.parse(get(KEY.token) ?? 'null') as Tokens | null; } catch { return null; } };
export const simklConnected = () => !!tokens()?.access;
export const simklDisconnect = () => put(KEY.token, null);
// Simkl's refresh token doesn't rotate, so a renewal may answer without one: then the one we have stays.
export const keep = (t: TokenAnswer): void => put(KEY.token, JSON.stringify({ access: t.access_token, refresh: t.refresh_token || tokens()?.refresh, expires: Date.now() + t.expires_in * 1000 }));

// A login that started under one client ID is only worth saving while sync is still on with that same ID.
// Storage is shared, so this also notices sync being turned off or the ID changed in another tab.
export const wanted = (client: string): boolean => syncOn() && simklClient() === client;

// The token as stored, never renewed. Used after a 429: same token the 429 answered, unless another tab
// renewed it during the wait, in which case theirs is the live one.
export const held = (): string => {
  const t = tokens();
  if (!t) throw new Error('Connect Simkl first.');
  return t.access;
};
