// A server on this machine that nothing should ever reach: tests point pages at it to prove that a request which would
// have left really didn't. Every connection counts, whatever it was going to say.
import net from 'node:net';
import dgram from 'node:dgram';

export async function startTrap() {
  const hits = [], sockets = new Set();
  const tcp = net.createServer(s => {
    sockets.add(s);
    const hit = { over: 'tcp', said: '' };
    hits.push(hit);
    s.on('data', d => { hit.said += d.toString('latin1').split('\r\n')[0].slice(0, 80); s.end('HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n'); });
    s.on('error', () => {}); s.on('close', () => sockets.delete(s));
  });
  await new Promise(r => { tcp.listen(0, '127.0.0.1', r); });
  const { port } = tcp.address(), udp = dgram.createSocket('udp4');
  udp.on('message', () => hits.push({ over: 'udp' }));
  await new Promise(r => { udp.bind(port, '127.0.0.1', r); });
  return { port, hits, async close() { for (const s of sockets) s.destroy(); udp.close(); await new Promise(r => { tcp.close(r); }); } };
}
