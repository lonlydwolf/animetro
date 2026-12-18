// A server on this machine that nothing should ever reach: tests point pages at it to prove that a request which would
// have left really didn't. Every connection counts, whatever it was going to say.
//
// It listens over TCP and UDP on one port number, so that whatever is sent to `port` counts, the ways over UDP too
// (QUIC, WebTransport). The system picks a free TCP port; its UDP side is very likely free as well, but not certainly,
// so a taken one means another pair.
import net from 'node:net';
import dgram from 'node:dgram';

const TRIES = 10;

export async function startTrap() {
  const hits = [], sockets = new Set();
  const visit = s => {
    sockets.add(s);
    const hit = { over: 'tcp', said: '' };
    hits.push(hit);
    s.on('data', d => { hit.said += d.toString('latin1').split('\r\n')[0].slice(0, 80); s.end('HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n'); });
    s.on('error', () => {}); s.on('close', () => sockets.delete(s));
  };
  for (let tried = 1; ; tried++) {
    const tcp = net.createServer(visit), udp = dgram.createSocket('udp4');
    udp.on('message', () => hits.push({ over: 'udp' }));
    try {
      await started(tcp, done => tcp.listen(0, '127.0.0.1', done));
      await started(udp, done => udp.bind(tcp.address().port, '127.0.0.1', done));
    } catch (e) {
      udp.close();
      await new Promise(r => { tcp.close(() => r()); });
      if (e.code !== 'EADDRINUSE') throw e;
      if (tried === TRIES) throw new Error(`The trap found no port free for both TCP and UDP on 127.0.0.1 in ${TRIES} tries`, { cause: e });
      continue;
    }
    udp.on('error', () => {}); // what a datagram was going to say doesn't matter, and an error is no visit
    const { port } = tcp.address();
    return { port, hits, async close() { for (const s of sockets) s.destroy(); udp.close(); await new Promise(r => { tcp.close(r); }); } };
  }
}

// Starts a server or socket, and fails if it can't (an 'error' instead of the callback).
const started = (it, start) => new Promise((resolve, reject) => {
  it.once('error', reject);
  start(() => { it.off('error', reject); resolve(); });
});
