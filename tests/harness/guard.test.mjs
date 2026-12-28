// The fixtures' server by itself: what it answers, what it refuses, and that its list of services is the app's own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import tls from 'node:tls';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startGuard } from '../support/guard.mjs';
import { KNOWN_HOSTS } from '../support/hosts.mjs';
import { World } from '../support/world.mjs';
import { startTrap } from '../support/trap.mjs';

const web = fileURLToPath(new URL('../../web', import.meta.url));
async function setup(t) {
  const world = new World(), guard = await startGuard({ web, world: () => world });
  world.origin = guard.origin;
  t.after(async () => { world.end(); await guard.close(); });
  return { world, guard };
}
// A request as a browser sends it: through the proxy, over TLS for https.
const viaProxy = (guard, url, { method = 'GET', headers = {}, body } = {}) => new Promise((resolve, reject) => {
  const u = new URL(url), answer = res => { const parts = []; res.on('data', d => parts.push(d)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) })); };
  if (u.protocol === 'http:') { http.request({ host: '127.0.0.1', port: guard.port, path: url, method, headers: { Host: u.host, ...headers } }, answer).on('error', reject).end(body); return; }
  http.request({ host: '127.0.0.1', port: guard.port, method: 'CONNECT', path: `${u.hostname}:${u.port || 443}` }).on('connect', (res, socket) => {
    if (res.statusCode !== 200) { socket.destroy(); resolve({ status: res.statusCode, tunnel: false }); return; }
    const secure = tls.connect({ socket, rejectUnauthorized: false });
    http.request({ createConnection: () => secure, path: u.pathname + u.search, method, headers: { Host: u.host, Connection: 'close', ...headers } }, answer).on('error', reject).end(body);
  }).on('error', reject).end();
});

test('the services are the ones the pages may contact, and no others', () => {
  const allowed = new Set();
  for (const f of readdirSync(web).filter(x => x.endsWith('.html'))) {
    const csp = readFileSync(`${web}/${f}`, 'utf8').match(/Content-Security-Policy" content="([^"]+)"/)[1];
    for (const [, host] of csp.matchAll(/https:\/\/([\w.-]+)/g)) allowed.add(host);
  }
  assert.deepEqual([...allowed].sort(), KNOWN_HOSTS.filter(h => h !== 'anilist.co').sort()); // anilist.co: the login page, navigated to
});
test('known services are answered over TLS, anything else is refused', async t => {
  const { guard } = await setup(t);
  assert.equal((await viaProxy(guard, 'https://s4.anilist.co/cover/test.png')).headers['content-type'], 'image/png');
  for (const url of ['https://not-a-service.example/', 'https://fonts.googleapis.com/css2?family=Dela+Gothic+One', 'https://graphql.anilist.co:8443/', 'https://graphql.anilist.co.evil.example/', 'http://graphql.anilist.co/', 'http://not-a-service.example/', 'http://localhost:1/', 'http://169.254.169.254/latest/meta-data/']) {
    assert.equal((await viaProxy(guard, url)).status, 403, url);
  }
  assert.equal(guard.blocked.length, 8);
  assert.deepEqual(guard.requests('images').length, 1);
});
test('a missing fixture is refused with what was asked', async t => {
  const { guard } = await setup(t);
  for (const url of ['https://kitsu.io/api/edge/manga/1', 'https://v.animethemes.moe/x.webm', 'https://www.youtube-nocookie.com/embed/abc', 'https://s4.anilist.co/real/cover.jpg', 'https://graphql.animethemes.moe/api/settings', 'https://anilist.co/user/somebody']) {
    assert.equal((await viaProxy(guard, url)).status, 501, url);
  }
  assert.ok(guard.blocked.every(e => /^missing fixture: /.test(e.reason)), JSON.stringify(guard.blocked));
});
test('files outside the app are not served', async t => {
  const { guard } = await setup(t);
  for (const path of ['/../package.json', '/%2e%2e/package.json', '/..%2fpackage.json', '/js/../../package.json']) {
    const status = await new Promise(r => { http.request({ host: '127.0.0.1', port: guard.port, path }, res => { res.resume(); r(res.statusCode); }).end(); });
    assert.equal(status, 404, path);
  }
});
test('a redirect only goes where the guard answers', async t => {
  const trap = await startTrap(), { guard, world } = await setup(t);
  t.after(() => trap.close());
  const to = async Location => { const stop = world.fail('kitsu', { status: 302, headers: { Location } }); const r = await viaProxy(guard, 'https://kitsu.io/api/edge/x'); stop(); return r.status; };
  for (const bad of [`http://127.0.0.1:${trap.port}/`, 'https://not-a-service.example/', '//not-a-service.example/', 'http://kitsu.io/', 'file:///etc/hosts']) assert.equal(await to(bad), 502, bad);
  for (const good of ['/elsewhere', 'https://media.kitsu.app/x', `${guard.origin}/pass.html`, 'animetro://auth#x']) assert.equal(await to(good), 302, good);
  assert.equal(trap.hits.length, 0);
});
test('tokens stay out of the log', async t => {
  const { guard, world } = await setup(t);
  await viaProxy(guard, 'https://graphql.anilist.co/', { method: 'POST', headers: { Authorization: `Bearer ${world.accounts.rider.token}` }, body: JSON.stringify({ query: '{Viewer{id}}' }) });
  await viaProxy(guard, 'https://anilist.co/api/v2/oauth/authorize?client_id=1&response_type=token&state=s3cret');
  await viaProxy(guard, 'https://not-a-service.example/?access_token=s3cret');
  // in what a query was given, and in the reason it was refused for
  const ask = (query, variables) => viaProxy(guard, 'https://graphql.anilist.co/', { method: 'POST', body: JSON.stringify({ query, variables }) });
  assert.equal((await ask('query($id: Int) { Media(id: $id) { id } }', { id: 9101, token: 's3cret', note: 'Bearer s3cret' })).status, 200);
  assert.equal((await ask('{ Media(id: 1, token: "s3cret", code: "s3cret", api_key: "s3cret") { id } } # token=s3cret', { access_token: 's3cret' })).status, 501);
  world.fail('kitsu', { match() { throw new Error('went wrong with access_token=s3cret'); } });
  await viaProxy(guard, 'https://kitsu.io/api/edge/mappings');
  assert.equal(guard.log.length, 6);
  assert.doesNotMatch(JSON.stringify(guard.log), /synthetic-token|s3cret/);
});
test('once idle, the log has what became of every request, held ones too', async t => {
  const { guard, world } = await setup(t), held = world.hold('kitsu', { before: true });
  const asked = viaProxy(guard, 'https://kitsu.io/api/edge/missing');
  await held.arrived();
  assert.equal(guard.blocked.length, 0);
  world.end();
  await guard.idle();
  assert.match(guard.blocked[0].reason, /^missing fixture: Kitsu GET/);
  assert.equal((await asked).status, 501);
});
test('closing leaves nothing open', async () => {
  const guard = await startGuard({ web, world: () => new World() });
  await viaProxy(guard, 'https://s4.anilist.co/cover/test.png');
  await guard.close();
  await assert.rejects(viaProxy(guard, 'https://s4.anilist.co/cover/test.png'), /ECONNREFUSED/);
});
