// npm run -s mac:driver: the Mac app's pages and native code, driven step by step without a window. One JSON object a
// line on stdin, one a line back: { ok, result } or { ok: false, error }, with anything new the app did in "events".
// `{"do":"help"}` lists the steps. The last line is the verdict: a step that failed, or anything the page had refused or
// threw, makes it false and the exit code 1.
import { createInterface } from 'node:readline';
import { relative } from 'node:path';
import { Driver } from './driver.mjs';
import { Run, repo } from '../support/runs.mjs';
import { redactJson, redactText } from '../support/redact.mjs';

const HELP = {
  open: 'page, as?: guest|rider|other|reader|empty|large|private, settings?: localStorage items. Waits until the page has its data. "as" starts over as that account',
  inspect: 'selector, text?, nth?, limit? → matching elements with attributes, text, visibility and box', text: 'selector? → the text of the page or of one element',
  click: 'selector, text?, nth?. Exactly one visible element', type: 'selector, value, nth?, submit?', select: 'selector, value, nth?', press: 'key, meta?, shift?, alt?, ctrl?', scroll: 'selector? or y: number | "end"', resize: 'width, height',
  wait: 'selector? and/or text?, gone?, timeout?', assert: 'selector or text, with text?, count?, gone?: like wait, but now', snapshot: 'name? → a PNG', js: 'code → what it returns, run in the page',
  callback: "as?, state?: \"match\" or any text. AniList's answer to a login, as the app gets it", login: 'approves: account | null. What AniList\'s login page does from now on', leave: 'answer: true|false. How "scores are still saving" is answered',
  service: 'name: anilist|simkl|kitsu|animethemes|images|fonts, state: ok|offline|busy|error', back: '', forward: '', reload: '',
  events: 'kind? → everything so far: navigate, open, save, look, remember, ask, dialog, console, refused, crash', console: 'the page\'s console and errors', network: 'requests by service, and those refused', writes: 'what was saved to AniList and Simkl',
  status: 'address, scores on their way, and proof that no window is open', quit: 'ends with the verdict, as closing stdin does',
};
const run = new Run('mac-driver');
const say = o => process.stdout.write(`${JSON.stringify(o)}\n`);
let d, failed = 0, stopping = false;
async function stop(code) {
  if (stopping) return;
  stopping = true;
  await d?.close();
  const problems = d?.problems ?? [], ok = !code && !failed && !problems.length;
  run.steps.push({ name: 'session', ok, network: d?.network ?? {}, failedSteps: failed, problems });
  run.close({ print: false });
  say({ ended: true, ok, failedSteps: failed, problems, summary: relative(repo, `${run.results}/summary.json`) });
  process.exit(code || (ok ? 0 : 1));
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => void stop(130));
const stops = new Map();

const STEPS = {
  help: () => HELP,
  open: c => d.open(c.page, c), inspect: c => d.inspect(c.selector, c), click: c => d.click(c.selector, c), type: c => d.type(c.selector, c.value, c), select: c => d.select(c.selector, c.value, c),
  text: async c => (c.selector ? (await d.inspect(c.selector, { nth: 0 })).elements[0].text : (await d.where()).text),
  press: c => d.press(c.key, c), scroll: c => d.scroll(c), wait: c => d.wait(c), js: c => d.js(c.code), callback: c => d.callback(c),
  async assert(c) {
    if (c.count !== undefined) { const { count } = await d.inspect(c.selector, { text: c.text ?? null, limit: 0 }); if (count !== c.count) throw new Error(`${count} match ${c.selector}, not ${c.count}`); return count; }
    return d.wait({ ...c, timeout: 0 });
  },
  async resize(c) { await d.resize(c.width, c.height); },
  async snapshot(c) { const r = await d.snapshot(c.name); return { ...r, file: relative(repo, r.file) }; },
  login(c) { if (c.approves !== null && !d.world.accounts[c.approves]?.token) throw new Error(`"${c.approves}" can't log in`); d.world.approves = c.approves; },
  leave: c => d.send('leave', { answer: c.answer === true }),
  service(c) {
    if (!['anilist', 'simkl', 'kitsu', 'animethemes', 'images', 'fonts'].includes(c.name)) throw new Error(`no service "${c.name}"`);
    const make = { ok: () => null, offline: () => d.world.offline(c.name), busy: () => d.world.rateLimit(c.name, { times: Infinity }), error: () => d.world.fail(c.name) }[c.state];
    if (!make) throw new Error('state is ok, offline, busy or error');
    stops.get(c.name)?.();
    stops.set(c.name, make());
  },
  back: () => d.send('back'), forward: () => d.send('forward'), reload: () => d.send('reload'),
  events: c => d.events.filter(e => !c.kind || e.event === c.kind), console: () => d.events.filter(e => e.event === 'console'),
  network: () => ({ services: d.network, refused: [...d.guard.blocked, ...d.refused].map(e => `${e.url}: ${e.reason}`) }),
  writes: () => ({ anilist: d.world.writes, simkl: d.world.simkl.writes }),
  async status() { const s = await d.status(); return { ...s, clipboard: s.clipboard === d.clipboard ? 'unchanged' : 'changed by something on this Mac' }; },
};
try {
  if (process.platform !== 'darwin') throw new Error("mac:driver needs macOS: it runs the Mac app's own code.");
  if (!(await run.build()).ok) throw new Error(`The app doesn't compile: see ${relative(repo, run.results)}/build.log`);
  d = await Driver.start({ web: run.env.ANIMETRO_TEST_WEB, out: run.results, env: run.env });
} catch (e) { say({ ok: false, error: redactText(e.message) }); await stop(1); }
let seen = d.events.length;
say({ ok: true, ready: true, files: relative(repo, run.results), help: '{"do":"help"}' });
for await (const text of createInterface({ input: process.stdin })) {
  if (!text.trim()) continue;
  let c = {};
  const answer = {};
  try {
    c = JSON.parse(text);
    if (c?.id !== undefined) answer.id = c.id;
    if (c?.do === 'quit') { say({ ...answer, ok: true }); break; }
    if (!Object.hasOwn(STEPS, c?.do ?? '')) throw new Error(`unsupported step "${c?.do}". Steps: ${Object.keys(HELP).join(', ')}`);
    const result = await STEPS[c.do](c);
    Object.assign(answer, { ok: true, ...(result != null && result !== true && { result: redactJson(result) }) });
  } catch (e) { failed++; Object.assign(answer, { ok: false, error: redactText(e.message) }); }
  const news = d.events.slice(seen).filter(e => e.event !== 'remember');
  seen = d.events.length;
  if (news.length && !['events', 'console'].includes(c?.do)) answer.events = redactJson(news.map(e => ({ ...e, at: undefined })));
  say(answer);
}
await stop(0);
