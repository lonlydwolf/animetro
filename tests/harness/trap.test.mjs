// The trap by itself: it starts even when the UDP side of the port it was given is taken, gives up tidily when no port
// will do, and an error on its UDP socket doesn't end the run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import dgram from 'node:dgram';
import { startTrap } from '../support/trap.mjs';

// How many TCP servers and UDP sockets this process has open: only `want`, once those just closed are gone (handles
// close a few turns of the loop after they're told to), or more.
const open = async want => {
  const count = () => process.getActiveResourcesInfo().filter(k => k === 'TCPServerWrap' || k === 'UDPWrap').length;
  for (let turn = 0; turn < 100 && count() > want; turn++) await new Promise(r => { setImmediate(r); });
  return count();
};
const bindUdp = (socket, port) => new Promise((resolve, reject) => { socket.once('error', reject); socket.bind(port, '127.0.0.1', () => { socket.off('error', reject); resolve(socket.address().port); }); });
const tcpFree = port => new Promise(resolve => { const s = net.createServer().once('error', () => resolve(false)); s.listen(port, '127.0.0.1', () => s.close(() => resolve(true))); });

// A port whose UDP side this test holds and whose TCP side is free: a pair the trap can't have.
async function takenPair(t) {
  for (;;) {
    const udp = dgram.createSocket('udp4'), port = await bindUdp(udp, 0);
    if (await tcpFree(port)) { t.after(() => udp.close()); return port; }
    udp.close();
  }
}
// The system's choice of a free TCP port, made for the trap: `port` for its first `times` choices.
function chooses(t, port, times) {
  const listen = net.Server.prototype.listen;
  let left = times;
  net.Server.prototype.listen = function (p, ...rest) { if (p === 0 && left > 0) { left--; p = port; } return listen.call(this, p, ...rest); };
  t.after(() => { net.Server.prototype.listen = listen; });
}

test('the trap starts on another port when the UDP side of its first one is taken', async t => {
  const before = await open(0), port = await takenPair(t);
  chooses(t, port, 1);
  const trap = await startTrap();
  assert.notEqual(trap.port, port);
  const probe = dgram.createSocket('udp4');
  await assert.rejects(bindUdp(probe, trap.port), { code: 'EADDRINUSE' }, 'its UDP side is on the same port');
  probe.close();
  await fetch(`http://127.0.0.1:${trap.port}/x`);
  assert.deepEqual(trap.hits, [{ over: 'tcp', said: 'GET /x HTTP/1.1' }]);
  await trap.close();
  assert.equal(await open(before + 1), before + 1, 'only the taken port is still open'); // the socket that holds it
});

test('the trap gives up when no port will do, says why, and leaves nothing open', async t => {
  const before = await open(0), port = await takenPair(t);
  chooses(t, port, Infinity);
  await assert.rejects(startTrap(), e => {
    assert.match(e.message, /^The trap found no port free for both TCP and UDP on 127\.0\.0\.1 in \d+ tries/);
    assert.equal(e.cause.code, 'EADDRINUSE');
    return true;
  });
  assert.equal(await open(before + 1), before + 1, 'only the taken port is still open');
});

test("an error on the trap's UDP socket once it has started isn't left unhandled", async t => {
  const create = dgram.createSocket, made = [];
  dgram.createSocket = (...args) => { const s = create(...args); made.push(s); return s; };
  t.after(() => { dgram.createSocket = create; });
  const trap = await startTrap();
  t.after(() => trap.close());
  assert.equal(made.length, 1);
  assert.doesNotThrow(() => made[0].emit('error', Object.assign(new Error('recvmsg failed'), { code: 'ECONNREFUSED' })));
  assert.deepEqual(trap.hits, []);
});
