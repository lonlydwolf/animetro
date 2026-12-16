// One test's worth of services: the shows and accounts, what the test says should go wrong, and what was written.
// A new World per test is what keeps tests apart; the guard asks whichever is current.
import { createHash } from 'node:crypto';
import { makeAccounts, makeShows, NOW } from './catalog.mjs';
import { MissingFixture } from './guard.mjs';
import * as anilist from './services/anilist.mjs';
import * as kitsu from './services/kitsu.mjs';
import * as simkl from './services/simkl.mjs';
import * as animethemes from './services/animethemes.mjs';
import * as assets from './services/assets.mjs';

const READ = { anilist: anilist.read };
const ANSWER = { anilist: anilist.answer, kitsu: kitsu.answer, simkl: simkl.answer, animethemes: animethemes.answer, images: assets.image, fonts: assets.font, media: assets.media, youtube: assets.youtube, 'anilist-site': assets.anilistSite };
// The response headers each service lets a page read: AniList doesn't expose Retry-After (see rate-limit.ts).
const EXPOSED = { anilist: 'X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset', simkl: 'Retry-After', animethemes: 'X-RateLimit-Remaining' };

export class World {
  shows = makeShows();
  accounts = makeAccounts(this.shows);
  writes = []; // AniList saves that went through, oldest first
  simkl = simkl.simkl();
  expired = new Set(); // AniList tokens that no longer work
  approves = 'rider'; // who AniList's login page logs in (an account's name here), or null to leave it waiting
  loginState; // the state that login answers with, if not the one it was given
  origin = ''; // where the app is, for the login to go back to
  recordings = []; // imported public answers (see recordings.mjs), used before the synthetic ones
  #rules = [];

  /** The time in the pages: the fixtures' moment, running since the test began. */
  now() { return NOW + Date.now() - this.startedAt; }
  startedAt = Date.now();

  /** `service` can't be reached, until the returned function is called. */
  offline(service) { return this.#rule({ service, offline: true }); }
  /** `service` answers with an error: status, headers and body, `times` times, to the requests `match` accepts. */
  fail(service, { status = 500, headers = {}, body = '{}', times = Infinity, match } = {}) { return this.#rule({ service, reply: { status, headers: { 'Content-Type': 'application/json', ...headers }, body }, times, match }); }
  /** `service` does its part (a save is saved), then its answer is cut off on the way back: the page can't read it. */
  lose(service, { times = Infinity, match } = {}) { return this.#rule({ service, lose: true, times, match }); }
  /** AniList or Simkl turns requests away for `seconds`. */
  rateLimit(service, { seconds = 2, times = 1, match } = {}) {
    return this.fail(service, { status: 429, times, match, headers: { 'Retry-After': String(seconds), 'X-RateLimit-Limit': '90', 'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': String(Math.ceil(this.now() / 1000) + seconds) }, body: '{"errors":[{"message":"Too Many Requests.","status":429}],"data":null}' });
  }
  /**
   * Keeps answers to matching requests back until release(). The service has done its part by then (a save is saved),
   * unless before: true, which holds the request itself.
   */
  hold(service, { match, before = false, times = Infinity } = {}) {
    let open, seen = 0, waiters = [];
    const gate = new Promise(r => { open = r; });
    const stop = this.#rule({ service, match, times, before, gate, open, hit() { seen++; waiters = waiters.filter(w => (seen >= w.n ? w.resolve() : true)); } });
    return {
      get count() { return seen; },
      /** Resolves once `n` requests are being held. */
      arrived: (n = 1) => new Promise(resolve => { if (seen >= n) resolve(); else waiters.push({ n, resolve }); }),
      release() { stop(); open(); },
    };
  }
  #rule(rule) { rule.left = rule.times ?? Infinity; this.#rules.push(rule); return () => { this.#rules = this.#rules.filter(r => r !== rule); }; }
  /** Lets go of everything still held, so nothing waits for a test that is over. */
  end() { for (const r of this.#rules) r.open?.(); this.#rules = []; }

  async handle(request) {
    const { service, method, headers } = request;
    const cors = { 'Access-Control-Allow-Origin': '*', ...(EXPOSED[service] && { 'Access-Control-Expose-Headers': EXPOSED[service] }) };
    if (method === 'OPTIONS') return { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': headers['access-control-request-headers'] ?? '*' }, note: { preflight: true } };
    const parsed = READ[service]?.(request);
    const about = { ...request, ...parsed };
    // one thing that goes wrong and one that holds the answer back can both apply
    const pick = wanted => { const r = this.#rules.find(x => x.service === service && x.left > 0 && wanted(x) && (!x.match || x.match(about))); if (r) r.left--; return r; };
    const rule = pick(r => r.reply || r.offline), wait = pick(r => r.gate), lost = !rule && pick(r => r.lose);
    const note = { ...(parsed && { fields: parsed.fields, mutation: parsed.mutation, variables: parsed.variables, personal: !!headers.authorization }) };
    if (wait?.before) { wait.hit(); await wait.gate; }
    if (rule?.offline) return { offline: true, note: { ...note, scenario: 'offline' } };
    if (rule?.reply) return { ...rule.reply, headers: { ...cors, ...rule.reply.headers }, note: { ...note, scenario: `status ${rule.reply.status}` } };
    const reply = this.recordings.find(r => r.key === recordingKey(request))?.reply ?? await this.#answer(request, parsed);
    if (wait && !wait.before) { wait.hit(); await wait.gate; }
    if (lost) return { ...reply, cut: true, headers: { ...cors, ...reply.headers }, note: { ...note, ...reply.note, scenario: 'answer lost' } };
    return { ...reply, headers: { ...cors, ...reply.headers }, note: { ...note, ...reply.note } };
  }
  async #answer(request, parsed) {
    if (!ANSWER[request.service]) throw new MissingFixture(`no fixtures for ${request.service}`);
    return ANSWER[request.service](this, request, parsed);
  }
}

/** What makes two public requests the same one: where it goes and what it asks, whitespace aside. */
export function recordingKey({ method, url, body }) {
  let ask = body ?? '';
  try { const { query, variables = {} } = JSON.parse(ask); if (query) ask = JSON.stringify([query.replace(/\s+/g, ' ').trim(), variables]); } catch { /* not GraphQL: as it is */ }
  const u = new URL(url);
  u.hash = '';
  u.searchParams.sort();
  return createHash('sha256').update(`${method} ${u.href}\n${ask}`).digest('hex').slice(0, 24);
}
