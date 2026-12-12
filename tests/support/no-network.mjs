// Loaded before every Node test process, Playwright's included (--import): a connection, name lookup or datagram to
// anywhere but this machine is refused before it is made, and the process that tried fails, even if its code caught the
// error. The unit tests swap fetch() themselves; this is for the one that forgets to.
import net from 'node:net';
import dns from 'node:dns';
import dgram from 'node:dgram';
import { appendFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

const LOCAL = /^(localhost|127(\.\d+){3}|::1|\[::1\]|::ffff:127(\.\d+){3})$/i;
const refused = [];
const refuse = (what, host) => {
  refused.push(`${what} to ${host}`);
  if (process.env.ANIMETRO_TEST_REFUSED) try { appendFileSync(process.env.ANIMETRO_TEST_REFUSED, `${what} ${host}\n`); } catch { /* the run is over */ }
  return Object.assign(new Error(`Blocked by the test guard: ${what} to ${host}. Tests have no network; give the code a fixture.`), { code: 'ENETBLOCKED' });
};
process.on('exit', () => {
  if (!refused.length) return;
  process.exitCode = 1;
  console.error(`Refused by the test guard (tests/support/no-network.mjs): ${refused.join(', ')}`);
});

const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const [o] = Array.isArray(args[0]) ? args[0] : args; // net passes its own normalized arguments as one array
  const path = typeof o === 'object' ? o?.path : typeof o === 'string' && Number.isNaN(+o) ? o : undefined;
  const host = typeof o === 'object' ? o?.host ?? 'localhost' : typeof args[1] === 'string' ? args[1] : 'localhost';
  if (!path && !LOCAL.test(host)) { const e = refuse('connection', host); process.nextTick(() => this.destroy(e)); return this; }
  return connect.apply(this, args);
};
// Only dns.lookup() of an address, or of localhost, is answered without asking anyone. The others always ask a name server.
const guardLookups = owner => {
  for (const name of Object.getOwnPropertyNames(owner).filter(k => /^(lookup|resolve|reverse)/.test(k) && typeof owner[k] === 'function')) {
    const real = owner[name];
    owner[name] = function (host, ...rest) {
      if (name === 'lookup' && (!host || LOCAL.test(host) || net.isIP(host))) return real.call(this, host, ...rest);
      const e = refuse('name lookup', host), done = rest.findLast(a => typeof a === 'function');
      if (done) { process.nextTick(done, e); return undefined; }
      return Promise.reject(e);
    };
  }
};
for (const owner of [dns, dns.promises, dns.Resolver.prototype, dns.promises.Resolver.prototype]) guardLookups(owner);
dgram.Socket.prototype.send = function (...args) { throw refuse('datagram', args.find(a => typeof a === 'string' && a.includes('.')) ?? 'somewhere'); };
syncBuiltinESMExports(); // import { lookup } from 'node:dns' gets these too
