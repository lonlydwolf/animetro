// Simkl: the device login, the library and the three kinds of write a backup sends. world.simkl decides how it goes:
//   login   'pending' | 'approved' | 'denied' | 'expired' | 'slow_down' | 'invalid_client'
//   library rows as /sync/all-items/anime gives them      unknown  AniList IDs Simkl can't match
//   access, refresh   the tokens it accepts               writes   every write it took, in order
import { MissingFixture } from '../guard.mjs';

const json = (status, body, headers) => ({ status, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
export const simkl = () => ({ login: 'pending', library: [], unknown: [], access: 'synthetic-simkl-access', refresh: 'synthetic-simkl-refresh', writes: [] });

export function answer(world, { method, url, headers, body }) {
  const s = world.simkl, form = new URLSearchParams(body), path = `${method} ${url.pathname}`;
  const tokens = () => json(200, { access_token: s.access, refresh_token: s.refresh, expires_in: 604800 });
  if (path === 'POST /oauth2/device') {
    return s.login === 'invalid_client' ? json(401, { error: 'invalid_client' })
      : json(200, { device_code: 'synthetic-device-code', user_code: 'TEST42', verification_uri: 'https://simkl.com/pin', verification_uri_complete: 'https://simkl.com/pin/TEST42', interval: 1, expires_in: 900 });
  }
  if (path === 'POST /oauth2/token') {
    if (form.get('grant_type') === 'refresh_token') return form.get('refresh_token') === s.refresh ? tokens() : json(400, { error: 'invalid_grant' });
    const error = { pending: 'authorization_pending', slow_down: 'slow_down', denied: 'access_denied', expired: 'expired_token' }[s.login];
    return error ? json(400, { error }) : tokens();
  }
  const known = path === 'GET /sync/all-items/anime' || ['POST /sync/history', 'POST /sync/add-to-list', 'POST /sync/ratings'].includes(path);
  if (!known) throw new MissingFixture(`Simkl ${path}`);
  if (headers.authorization !== `Bearer ${s.access}`) return json(401, { error: 'user_token_failed' });
  if (method === 'GET') return json(200, { anime: s.library });
  const sent = JSON.parse(body);
  s.writes.push({ path: url.pathname, ...sent });
  return json(201, { added: {}, not_found: { anime: sent.anime.filter(x => s.unknown.includes(+x.ids?.anilist)).map(x => ({ ids: x.ids })) } });
}
