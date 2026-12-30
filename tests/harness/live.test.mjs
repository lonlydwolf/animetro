// test:live's promises, kept against a server on this machine: the budget is never exceeded, agents take turns, a
// service that asks for a break gets it, and nothing but a public read is ever sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { fork } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LiveClient, Refused, MAX_BUDGET, HOURLY } from '../live/client.mjs';
import { live } from '../live/run.mjs';

// A stand-in for a service. answers: what to say to each request in turn (the last one repeats). hang: never answers.
// cut: the connection drops after the headers and the first of the body.
async function double(t, answers) {
  const got = [], state = mkdtempSync(join(tmpdir(), 'animetro-live-test-'));
  const server = http.createServer((req, res) => {
    let body = ''; req.on('data', d => { body += d; });
    req.on('end', () => {
      const a = answers[Math.min(got.length, answers.length - 1)];
      got.push({ at: Date.now(), method: req.method, url: req.url, host: req.headers['x-forwarded-host'], headers: req.headers, body });
      if (a.hang) return;
      res.writeHead(a.status ?? 200, { ...a.headers, ...(a.cut && { 'Content-Length': '100' }) });
      if (a.cut) res.write('{', () => setTimeout(() => res.destroy(), 20)); else res.end(a.body ?? '{"data":{}}');
    });
  });
  await new Promise(r => { server.listen(0, '127.0.0.1', r); });
  t.after(() => { server.closeAllConnections(); server.close(); rmSync(state, { recursive: true, force: true }); });
  const { port } = server.address();
  return { got, port, state, options: { state, gap: 20, locate: url => `http://127.0.0.1:${port}${url.pathname}${url.search}` } };
}
const Q = { url: 'https://graphql.anilist.co/', query: '{ Media(id: 1) { id } }' };

test('the budget counts every request, redirects and retries included', async t => {
  const d = await double(t, [{ status: 302, headers: { Location: 'https://graphql.anilist.co/there' } }, { status: 500 }, {}]);
  const c = new LiveClient({ service: 'anilist', budget: 3, ...d.options });
  assert.equal((await c.ask(Q)).status, 200);
  assert.equal(c.sent, 3); // the first, where it was sent to, and the second try
  await assert.rejects(c.ask(Q), e => e instanceof Refused && /budget of 3 requests is spent/.test(e.message));
  assert.equal(d.got.length, 3);
});
test('a redirect loop stops at the budget', async t => {
  const d = await double(t, [{ status: 302, headers: { Location: 'https://graphql.anilist.co/again' } }]);
  await assert.rejects(new LiveClient({ service: 'anilist', budget: 2, ...d.options }).ask(Q), /budget of 2/);
  assert.equal(d.got.length, 2);
});
test('a redirect anywhere else is refused and not paid for', async t => {
  for (const to of ['https://not-a-service.example/', 'http://graphql.anilist.co/', 'https://graphql.anilist.co:8443/', 'https://kitsu.io/']) {
    const d = await double(t, [{ status: 302, headers: { Location: to } }]);
    const c = new LiveClient({ service: 'anilist', budget: 5, ...d.options });
    await assert.rejects(c.ask(Q), /is not on anilist's list/);
    assert.equal(d.got.length, 1);
  }
});
test('writes and questions about people are never sent', async t => {
  const d = await double(t, [{}]);
  const c = new LiveClient({ service: 'anilist', budget: 5, ...d.options });
  for (const query of ['mutation { SaveMediaListEntry(mediaId: 1, progress: 1) { id } }', 'query a { Media(id: 1) { id } } mutation b { DeleteMediaListEntry(id: 1) { deleted } }', 'subscription { x }', '{ Viewer { id } }', '{ x: User(name: "a") { id } }', '{ Media(id: 1) { mediaListEntry { id } } }', '{ Page { users { id name } } }', '{ Page { mediaList(userId: 1) { id } } }', 'not graphql', '']) {
    await assert.rejects(c.ask({ ...Q, query }), /^Refused: Not sent/, query);
  }
  assert.equal(c.sent, 0);
  assert.equal(d.got.length, 0);
});
test('no login, cookie or name goes along', async t => {
  const d = await double(t, [{ headers: { 'Set-Cookie': 'a=b' } }, {}]);
  const c = new LiveClient({ service: 'anilist', budget: 2, ...d.options });
  await c.ask(Q); await c.ask(Q);
  for (const { headers } of d.got) {
    assert.equal(headers.authorization ?? headers.cookie, undefined);
    assert.doesNotMatch(JSON.stringify(headers), /animetro/i);
  }
});
test('Retry-After is waited out before the second try, and two refusals end it', async t => {
  const d = await double(t, [{ status: 429, headers: { 'Retry-After': '1' } }, {}]);
  await new LiveClient({ service: 'anilist', budget: 5, ...d.options }).ask(Q);
  assert.ok(d.got[1].at - d.got[0].at >= 990);
  const busy = await double(t, [{ status: 429, headers: { 'Retry-After': '1' } }]);
  const c = new LiveClient({ service: 'anilist', budget: 5, ...busy.options });
  await assert.rejects(c.ask(Q), /answered 429 twice/);
  await assert.rejects(c.ask(Q), /earlier failure/);
  assert.equal(busy.got.length, 2);
});
test('a break asked of one agent holds for the next one', async t => {
  const d = await double(t, [{ headers: { 'X-RateLimit-Remaining': '3', 'Retry-After': '120' } }]);
  await new LiveClient({ service: 'anilist', budget: 1, ...d.options }).ask(Q);
  await assert.rejects(new LiveClient({ service: 'anilist', budget: 1, ...d.options }).ask(Q), /asked for a break/);
  assert.equal(d.got.length, 1);
});
test('a break is remembered even if the rest of the answer never comes', async t => {
  const d = await double(t, [{ status: 429, headers: { 'Retry-After': '120' }, cut: true }]);
  await assert.rejects(new LiveClient({ service: 'anilist', budget: 2, ...d.options }).ask(Q));
  await assert.rejects(new LiveClient({ service: 'anilist', budget: 1, ...d.options }).ask(Q), /asked for a break/);
  assert.equal(d.got.length, 1);
});
test('the machine has an hourly limit however many agents ask', async t => {
  const d = await double(t, [{}]);
  writeFileSync(join(d.state, 'anilist.json'), JSON.stringify({ next: 0, until: 0, hour: Array(HOURLY).fill(Date.now() - 1000) }));
  await assert.rejects(new LiveClient({ service: 'anilist', budget: 5, ...d.options }).ask(Q), /in the last hour/);
  assert.equal(d.got.length, 0);
});
test('a damaged record of earlier requests stops everything instead of starting the count again', async t => {
  const d = await double(t, [{}]);
  for (const damaged of ['', '{"next":0,"unt', 'null', '{}', '{"next":0,"until":null,"hour":[]}', '{"next":0,"until":0,"hour":{}}']) {
    writeFileSync(join(d.state, 'anilist.json'), damaged);
    await assert.rejects(new LiveClient({ service: 'anilist', budget: 5, ...d.options }).ask(Q), e => e instanceof Refused && /record of earlier requests is damaged/.test(e.message), damaged);
    assert.equal(readFileSync(join(d.state, 'anilist.json'), 'utf8'), damaged);
  }
  assert.equal(d.got.length, 0);
});
test('agents in separate processes take turns and keep the gap', async t => {
  const d = await double(t, [{}]);
  const agents = Array.from({ length: 4 }, () => fork(fileURLToPath(import.meta.resolve('./live-agent.mjs')), [String(d.port), d.state, '3'], { execArgv: [] }));
  assert.deepEqual(await Promise.all(agents.map(a => new Promise(r => { a.on('exit', r); }))), [0, 0, 0, 0]);
  assert.equal(d.got.length, 12);
  const gaps = d.got.slice(1).map((g, i) => g.at - d.got[i].at);
  assert.ok(Math.min(...gaps) >= 55, `gaps: ${gaps}`); // 60 ms asked for, timers aside
  assert.equal(JSON.parse(readFileSync(join(d.state, 'anilist.json'), 'utf8')).hour.length, 12); // no count lost to a race
});
test('when the agent whose turn it is gets killed, the others go on one at a time', async t => {
  const d = await double(t, [{ hang: true }, {}]);
  const agent = n => fork(fileURLToPath(import.meta.resolve('./live-agent.mjs')), [String(d.port), d.state, String(n)], { execArgv: [] });
  const first = agent(1);
  while (!d.got.length) await new Promise(r => { setTimeout(r, 20); });
  const others = Array.from({ length: 4 }, () => agent(2)), ended = Promise.all(others.map(a => new Promise(r => { a.on('exit', r); })));
  await new Promise(r => { setTimeout(r, 500); });
  assert.equal(d.got.length, 1); // all waiting for the first
  first.kill('SIGKILL');
  assert.deepEqual(await ended, [0, 0, 0, 0]);
  assert.equal(d.got.length, 9);
  const gaps = d.got.slice(1).map((g, i) => g.at - d.got[i].at);
  assert.ok(Math.min(...gaps) >= 55, `gaps: ${gaps}`);
  assert.equal(JSON.parse(readFileSync(join(d.state, 'anilist.json'), 'utf8')).hour.length, 9);
});

test('the command insists on a service and a budget, and refuses CI', async t => {
  const d = await double(t, [{}]);
  const run = async (args, env = {}) => { const out = []; const code = await live(args, { env, client: d.options, print: s => out.push(s) }); return [code, out.join('\n')]; };
  for (const args of [[], ['--service', 'anilist'], ['--budget', '3'], ['--service', 'anilist', '--budget', '0'], ['--service', 'anilist', '--budget', String(MAX_BUDGET + 1)], ['--service', 'anilist', '--budget', '2.5'], ['--service', 'anilist', '--budget', 'Infinity'], ['--service', 'youtube', '--budget', '3'], ['--service', 'anilist', '--budget', '3', '--token', 'x']]) {
    const [code, out] = await run(args);
    assert.equal(code, 2, args.join(' '));
    assert.match(out, /Usage/);
  }
  assert.equal((await run(['--service', 'anilist', '--budget', '3'], { CI: 'true' }))[0], 2);
  assert.equal(d.got.length, 0);
});
test('the command stops at its budget and says what it left out', async t => {
  const d = await double(t, [{ body: JSON.stringify({ data: { __schema: { types: [] } } }) }]);
  const out = [];
  assert.equal(await live(['--service', 'anilist', '--budget', '1'], { env: {}, client: d.options, print: s => out.push(s) }), 1);
  assert.equal(d.got.length, 1);
  assert.match(out.join('\n'), /FAIL {2}anilist schema {2}\(AniList no longer has: .*Media/);
  assert.match(out.join('\n'), /skip {2}anilist search/);
  assert.match(out.join('\n'), /1 of 1 live requests/);
});
test('--only asks just that question, once, and a refusal comes with its reason', async t => {
  const d = await double(t, [{ status: 400, body: JSON.stringify({ errors: [{ message: 'Max query complexity' }] }) }]), out = [];
  const run = (...more) => live(['--service', 'anilist', '--budget', '1', ...more], { env: {}, client: d.options, print: s => out.push(s) });
  assert.equal(await run('--only', 'nothing'), 2);
  assert.equal(d.got.length, 0);
  assert.equal(await run('--only', 'relations'), 1);
  assert.equal(d.got.length, 1);
  assert.match(out.join('\n'), /FAIL {2}anilist relations {2}\(answered 400: Max query complexity\)/);
  assert.doesNotMatch(out.join('\n'), /skip/);
});
