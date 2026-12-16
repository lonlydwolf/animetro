// Logging in to Simkl with a short code you approve on simkl.com, and renewing that login when it's due or rejected.
import { cancelled, sleep, exclusive, LOCK } from './turns.js';
import { simklClient, simklDisconnect, tokens, keep, wanted, reach, type Tokens, type TokenAnswer } from './settings.js';

export const API = 'https://api.simkl.com';

// Simkl's OAuth answers.
export interface DeviceCode { device_code: string; user_code: string; verification_uri: string; verification_uri_complete?: string; interval?: number; expires_in?: number }
interface OAuthError { error?: string; error_description?: string }

// json is whatever Simkl sent, so its fields may be missing (an empty or unreadable body is {}): check before trusting
async function oauth<T>(path: string, fields: Record<string, string>, signal?: AbortSignal): Promise<{ ok: boolean; status: number; json: Partial<T> & OAuthError }> {
  const res = await reach(API + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: simklClient(), ...fields }),
    signal,
  }).catch(() => { throw signal?.aborted ? cancelled() : new Error("Couldn't reach Simkl. Check your connection."); });
  const body: unknown = await res.json().catch(() => null);
  const json = (body && typeof body === 'object' ? body : {}) as Partial<T> & OAuthError; // null, a number or a string reads as {}
  if (signal?.aborted) throw cancelled(); // a fetch can finish after the cancel; drop what it brought
  return { ok: res.ok, status: res.status, json };
}

const isDeviceCode = (j: Partial<DeviceCode>): j is DeviceCode => [j.device_code, j.user_code, j.verification_uri].every(v => typeof v === 'string' && v !== '');
const isToken = (j: Partial<TokenAnswer>): j is TokenAnswer => typeof j.access_token === 'string' && j.access_token !== '' && typeof j.expires_in === 'number';
const incomplete = () => new Error('Simkl sent an incomplete answer. Try again.');

// Device login: Simkl gives a short code, you approve it on simkl.com, we poll until it lands.
export async function startLogin(signal?: AbortSignal): Promise<DeviceCode> {
  const r = await oauth<DeviceCode>('/oauth2/device', { scope: 'media:read media:write' }, signal);
  if (r.ok) { if (isDeviceCode(r.json)) return r.json; throw incomplete(); } // { device_code, user_code, verification_uri, verification_uri_complete, interval, expires_in }
  throw new Error(r.json.error === 'invalid_client'
    ? "Simkl doesn't accept that client ID. Check it, and that the app was created on simkl.com/settings/developer as a new (AUTH V2) app."
    : r.json.error_description || `Simkl answered ${r.status}.`);
}
export async function waitForLogin(code: DeviceCode, signal?: AbortSignal): Promise<void> {
  const client = simklClient();
  let wait = (code.interval || 5) * 1000;
  const end = Date.now() + (code.expires_in || 900) * 1000;
  while (Date.now() < end) {
    await sleep(wait, signal);
    if (!wanted(client)) throw cancelled();
    const r = await oauth<TokenAnswer>('/oauth2/token', { grant_type: 'urn:ietf:params:oauth:grant-type:device_code', device_code: code.device_code }, signal);
    if (signal?.aborted || !wanted(client)) throw cancelled(); // checked right before saving, after the last await
    if (r.ok) { if (!isToken(r.json)) throw incomplete(); keep(r.json); return; }
    const err = r.json.error;
    if (err === 'slow_down') wait += 5000;
    else if (err !== 'authorization_pending') throw new Error(err === 'access_denied' ? 'You declined on Simkl.' : err === 'expired_token' ? 'The code expired. Try again.' : r.json.error_description || 'Simkl login failed.');
  }
  throw new Error('The code expired. Try again.');
}

// Access tokens last 7 days; the refresh token gets a new one for 180 days. It doesn't change itself (Simkl's
// refresh tokens don't rotate), but each renewal replaces the access token, so the previous one stops working.
// stale: the access token Simkl just rejected (401). Renew if that's still the stored one, even if not due.
const due = (t: Tokens, stale?: string): boolean => (stale ? t.access === stale : Date.now() >= t.expires - 864e5);
export async function access(stale?: string): Promise<string> {
  const t = tokens();
  if (!t) throw new Error('Connect Simkl first.');
  return due(t, stale) ? exclusive(LOCK.renew, () => renew(stale)) : t.access;
}
async function renew(stale?: string): Promise<string> {
  const t = tokens(); // re-read under the lock: another tab or call may have renewed while we waited
  if (!t) throw new Error('Connect Simkl first.');
  if (!due(t, stale)) return t.access;
  const client = simklClient();
  const r = await oauth<TokenAnswer>('/oauth2/token', { grant_type: 'refresh_token', refresh_token: t.refresh ?? '' }); // throws, connected, if unreachable
  // Checked after the request, right before saving: never bring back a login that was dropped meanwhile,
  // and if another tab renewed it meanwhile, theirs is the live one (ours may now be the rejected old one).
  // That shows in the access token: the refresh token doesn't rotate, so it looks the same after their renewal.
  const now = tokens();
  if (!wanted(client) || !now) throw new Error('Simkl was disconnected.');
  if (now.access !== t.access) return now.access;
  if (r.ok && isToken(r.json)) { keep(r.json); return r.json.access_token; }
  // Only a rejected refresh token means the login is gone. A busy or broken Simkl (5xx, 429) keeps it.
  if (r.status === 400 || r.status === 401) { simklDisconnect(); throw new Error('Your Simkl login ran out. Connect again.'); }
  if (!stale && Date.now() < t.expires) return t.access; // renewal was early anyway; the current token still works
  throw new Error(`Simkl couldn't renew your login just now (it answered ${r.status}). You're still connected; try again in a minute.`);
}
