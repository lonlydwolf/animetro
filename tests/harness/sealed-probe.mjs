// Tries every way out of a Node process that no-network.mjs closed, for isolation.test.mjs. The address is one reserved
// for documentation: nothing would answer there either.
import net from 'node:net';
import dns, { resolve4 } from 'node:dns';
import dgram from 'node:dgram';
import http from 'node:http';

const said = e => `${e.code ?? e.cause?.code ?? ''} ${e.message} ${e.cause?.message ?? ''}`;
const out = {};
out.fetch = await fetch('http://192.0.2.1/').then(() => 'reached', said);
out['fetch by name'] = await fetch('https://not-a-service.example/').then(() => 'reached', said);
out.socket = await new Promise(r => { net.connect(80, '192.0.2.1').on('connect', () => r('reached')).on('error', e => r(said(e))); });
out.http = await new Promise(r => { http.get('http://not-a-service.example/').on('response', () => r('reached')).on('error', e => r(said(e))); });
out.lookup = await new Promise(r => { dns.lookup('not-a-service.example', e => r(e ? said(e) : 'reached')); });
out.resolve = await dns.promises.resolve4('not-a-service.example').then(() => 'reached', said);
// these ask a name server even for an address
out['resolve an address'] = await dns.promises.resolve4('192.0.2.1').then(() => 'reached', said);
out['name of an address'] = await dns.promises.reverse('127.0.0.1').then(() => 'reached', said);
out['service of an address'] = await dns.promises.lookupService('192.0.2.1', 80).then(() => 'reached', said);
out['a resolver of its own'] = await new dns.promises.Resolver().resolve4('not-a-service.example').then(() => 'reached', said);
out['one with callbacks'] = await new Promise(r => { new dns.Resolver().resolve4('not-a-service.example', e => r(e ? said(e) : 'reached')); });
out['a function imported by name'] = await new Promise(r => { resolve4('not-a-service.example', e => r(e ? said(e) : 'reached')); });
out['looking up an address'] = await dns.promises.lookup('127.0.0.1').then(() => 'ok', said);
try { dgram.createSocket('udp4').unref().send('x', 53, '192.0.2.1'); out.datagram = 'sent'; } catch (e) { out.datagram = said(e); }
const server = http.createServer((_, res) => res.end('ok'));
await new Promise(r => { server.listen(0, '127.0.0.1', r); });
out.loopback = await fetch(`http://127.0.0.1:${server.address().port}/`).then(r => r.text(), said);
server.closeAllConnections(); server.close();
console.log(JSON.stringify(out));
