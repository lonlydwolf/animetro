// The only network a test page has. Every browser the tests open (Playwright's Chromium and WebKit, and the Mac
// driver's WKWebView) is given this loopback server as its proxy, so fetches, fonts, pictures, media, embeds,
// preconnects, redirects and WebSockets all arrive here before anything could leave the machine. It answers for the
// services Animetro uses from tests/support/services/, over real HTTPS (with a throwaway certificate), and serves the
// app's own files. Anything else is refused and written down, and the test that asked fails.
//
// There is no code here that opens a connection, so a missing fixture cannot turn into a real request.
import http from 'node:http';
import tls from 'node:tls';
import { readFile } from 'node:fs/promises';
import { join, normalize, extname, sep } from 'node:path';
import { certificate } from './certificate.mjs';
import { serviceFor } from './hosts.mjs';
import { redactJson, redactText, redactUrl } from './redact.mjs';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.map': 'application/json',
  '.webp': 'image/webp', '.woff': 'font/woff', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

/** Thrown by a service when it has no answer for a request: the request is refused and the test fails. */
export class MissingFixture extends Error {
  constructor(message) { super(message); this.name = 'MissingFixture'; }
}

/**
 * Starts a guard on a free loopback port.
 *   web: the folder the app is served from (a run's own build, see stage.mjs)
 *   world(): the fixtures answering right now (see world.mjs); it can be swapped between tests
 */
export async function startGuard({ web, world }) {
  let log = [];
  const certs = certificate(); // now, so that failing to make one stops a test here and doesn't leave a page waiting
  const sockets = new Set(), answering = new Set();
  const note = entry => { log.push({ at: Date.now(), ...entry }); return entry; };
  const blocked = (url, reason, extra = {}) => note({ kind: 'blocked', service: serviceFor(url.hostname) ?? 'unknown', url: redactUrl(url), reason: redactText(reason), ...extra });

  // The app's files, for requests to this server's own address.
  async function file(url, res) {
    const path = normalize(decodeURIComponent(url.pathname)).replace(/^[/\\]+/, '') || 'index.html';
    const full = join(web, path);
    const body = full.startsWith(web + sep) ? await readFile(full).catch(() => null) : null;
    note({ kind: 'app', service: 'app', url: url.pathname, status: body ? 200 : 404 });
    res.writeHead(body ? 200 : 404, { 'Content-Type': body ? TYPES[extname(full)] ?? 'application/octet-stream' : 'text/plain', 'Cache-Control': 'no-store' });
    res.end(body ?? 'Not found');
  }

  async function answer(req, res, base) {
    let url;
    try { url = new URL(req.url, base); } catch { res.writeHead(400).end(); return; }
    if (url.host === `127.0.0.1:${port}`) { await file(url, res); return; }
    const service = serviceFor(url.hostname);
    if (!service || url.protocol !== 'https:') {
      blocked(url, service ? 'plain http' : 'unrecognized destination', { method: req.method });
      res.writeHead(403, { 'Content-Type': 'text/plain' }).end(`Blocked by the test guard: ${url.hostname} is not a service the tests know.`);
      return;
    }
    const chunks = [];
    try { for await (const c of req) chunks.push(c); } catch { return; } // the page gave up on it
    const request = { service, method: req.method, url, headers: req.headers, body: Buffer.concat(chunks).toString('utf8') };
    let reply;
    try {
      reply = await world().handle(request);
      if (!reply) throw new MissingFixture('no fixture answers it');
    } catch (e) {
      blocked(url, e instanceof MissingFixture ? `missing fixture: ${e.message}` : `fixture error: ${e.stack}`, { method: req.method });
      if (!res.destroyed) res.writeHead(501, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' }).end('Blocked by the test guard: no fixture.');
      return;
    }
    // A browser may follow a redirect without its proxy (WebKit does, to another loopback port), so one is only sent on
    // to a place this guard answers for: itself, a known service, or the Mac app's own scheme.
    const to = reply.headers && Object.entries(reply.headers).find(([k]) => k.toLowerCase() === 'location')?.[1];
    if (to) {
      const next = new URL(to, url);
      if (!(next.origin === `http://127.0.0.1:${port}` || next.protocol === 'animetro:' || (next.protocol === 'https:' && !next.port && serviceFor(next.hostname)))) {
        blocked(next, 'redirect to an unrecognized destination', { method: req.method, from: redactUrl(url) });
        if (!res.destroyed) res.writeHead(502, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' }).end('Blocked by the test guard: redirect.');
        return;
      }
    }
    const entry = note({ kind: 'mocked', service, method: req.method, url: redactUrl(url), status: reply.status ?? 200, ...redactJson(reply.note ?? {}) });
    if (reply.offline) { entry.status = 0; res.destroy(); return; }
    if (res.destroyed) { entry.abandoned = true; return; }
    const body = Buffer.isBuffer(reply.body) ? reply.body : Buffer.from(reply.body ?? '');
    res.writeHead(reply.status ?? 200, { 'Cache-Control': 'no-store', ...reply.headers, 'Content-Length': body.length });
    // an answer cut off on its way back (world.lose): part of the body, then the connection drops. Not before the
    // first byte: a browser may quietly send a request again whose connection dropped before any answer came.
    if (reply.cut) { res.write(body.subarray(0, Math.floor(body.length / 2)), () => res.destroy()); return; } // destroy once those bytes are out
    res.end(req.method === 'HEAD' ? undefined : body);
  }
  const fail = (res, e) => { note({ kind: 'blocked', service: 'unknown', url: '', reason: redactText(`guard error: ${e.stack}`) }); res.destroy(); };
  const take = (req, res, base) => { const done = answer(req, res, base).catch(e => fail(res, e)).finally(() => answering.delete(done)); answering.add(done); };

  // Plain HTTP, and everything inside an HTTPS tunnel (its host travels on the socket).
  const server = http.createServer((req, res) => take(req, res, `http://${req.headers.host}`));
  const secure = http.createServer((req, res) => take(req, res, `https://${req.socket.tunnelHost}`));
  const refuseUpgrade = scheme => (req, socket) => {
    const host = socket.tunnelHost ?? req.headers.host;
    let url; try { url = new URL(req.url, `${scheme}://${host}`); } catch { url = new URL(`${scheme}://unknown/`); }
    blocked(url, 'WebSocket');
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
  };
  server.on('upgrade', refuseUpgrade('ws'));
  secure.on('upgrade', refuseUpgrade('wss'));
  for (const s of [server, secure]) s.on('clientError', (_, socket) => socket.destroy());
  const track = socket => { sockets.add(socket); socket.on('error', () => {}); socket.on('close', () => sockets.delete(socket)); };
  server.on('connection', track);

  // HTTPS: a browser asks its proxy for a tunnel to host:443 first. For a known service the other end of the tunnel is
  // right here; for anyone else there is no tunnel.
  server.on('connect', (req, socket, head) => {
    const at = req.url.lastIndexOf(':'), host = req.url.slice(0, at), portOf = req.url.slice(at + 1);
    if (!serviceFor(host) || portOf !== '443') {
      let url; try { url = new URL(`https://${req.url}/`); } catch { url = new URL('https://unknown/'); }
      blocked(url, 'unrecognized destination', { method: 'CONNECT' });
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    if (head.length) socket.unshift(head);
    const inner = new tls.TLSSocket(socket, { isServer: true, ...certs, ALPNProtocols: ['http/1.1'] });
    inner.tunnelHost = host;
    inner.on('error', () => {}); // a preconnect that was never used, or a page that went away
    secure.emit('connection', inner);
  });

  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const { port } = server.address();
  return {
    port,
    origin: `http://127.0.0.1:${port}`,
    get log() { return log; },
    get blocked() { return log.filter(e => e.kind === 'blocked'); },
    /** Requests answered for a service (CORS preflights aside), optionally only those `match` accepts. */
    requests: (service, match = () => true) => log.filter(e => e.kind === 'mocked' && e.service === service && !e.preflight && match(e)),
    /** Takes the log and starts a new one. */
    reset() { const was = log; log = []; return was; },
    /** Waits until no request is still being answered, so that the log has them all. Let go of held ones first. */
    async idle(limit = 3_000) {
      for (const end = Date.now() + limit; answering.size && Date.now() < end;) await Promise.race([Promise.allSettled([...answering]), new Promise(r => { setTimeout(r, 50); })]);
    },
    async close() {
      for (const s of sockets) s.destroy();
      await Promise.all([server, secure].map(s => new Promise(r => { s.closeAllConnections?.(); s.close(() => r()); })));
    },
  };
}
