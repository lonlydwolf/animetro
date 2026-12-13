// The only code in the tests that asks a real service anything, and only for `npm run test:live`. Every request it sends,
// redirects and retries included, is taken off a budget before it goes; requests from every checkout on this machine
// take turns through one lock and share what a service last said about slowing down. It can't write: queries are parsed
// and anything but a read of public data is refused, and it has no way to carry a login.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { refusal } from '../support/recordings.mjs';
import { redactUrl } from '../support/redact.mjs';

export const SERVICES = {
  anilist: { hosts: ['graphql.anilist.co'], gap: 2500 },
  kitsu: { hosts: ['kitsu.io', 'kitsu.app'], gap: 2000 },
  animethemes: { hosts: ['graphql.animethemes.moe'], gap: 2500 },
};
export const MAX_BUDGET = 20, HOURLY = 60; // per command; per service and hour, all agents together
const PATIENCE = 65_000; // the longest wait a service can ask for before giving up instead

/** Stopped on purpose: out of budget, refused, or told to wait longer than is reasonable. */
export class Refused extends Error { constructor(message) { super(message); this.name = 'Refused'; } }

const pause = ms => new Promise(r => { setTimeout(r, ms); });

export class LiveClient {
  sent = 0;
  log = [];
  #lost = false;

  /**
   * budget: the most requests this client may send. The rest is for its own tests, which run against a server on this
   * machine: where the shared state is, how long the gaps are, and where a host really is.
   */
  constructor({ service, budget, state = join(tmpdir(), 'animetro-live'), gap = SERVICES[service]?.gap, patience = PATIENCE, locate = url => url }) {
    if (!Object.hasOwn(SERVICES, service)) throw new Refused(`Unknown service "${service}". One of: ${Object.keys(SERVICES).join(', ')}.`);
    if (!Number.isInteger(budget) || budget < 1 || budget > MAX_BUDGET) throw new Refused(`The budget has to be a whole number from 1 to ${MAX_BUDGET}.`);
    Object.assign(this, { service, budget, state, gap, patience, locate });
    mkdirSync(state, { recursive: true });
    this.file = join(state, `${service}.json`);
    this.turnPort = 20_000 + createHash('sha256').update(this.file).digest().readUInt16BE(0) % 10_000;
  }

  // One requester at a time on this machine. Whoever listens on this port has the turn: the system gives it to one process
  // only and takes it back the moment that process ends, however it ends, so there is never an old lock to clear away.
  async #turn(run) {
    const turn = net.createServer(s => s.destroy());
    for (const end = Date.now() + 5 * 60_000; ;) {
      const taken = await new Promise((resolve, reject) => {
        turn.once('error', e => (e.code === 'EADDRINUSE' ? resolve(true) : reject(e)));
        turn.listen({ host: '127.0.0.1', port: this.turnPort, exclusive: true }, () => resolve(false));
      });
      turn.removeAllListeners('error').removeAllListeners('listening');
      if (!taken) break;
      if (Date.now() > end) throw new Refused(`Another agent has been asking ${this.service} for five minutes (or another program uses port ${this.turnPort}). Try later.`);
      await pause(20 + Math.random() * 80);
    }
    try { return await run(); } finally { await new Promise(r => { turn.close(r); }); }
  }
  // What earlier requests left for this one. No file is a first request; one that can't be read might hide a limit that was
  // reached, so then nothing is sent.
  #shared() {
    let text;
    try { text = readFileSync(this.file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return { next: 0, until: 0, hour: [] }; throw e; }
    let s; try { s = JSON.parse(text); } catch { /* refused below */ }
    if (![s?.next, s?.until].every(Number.isFinite) || !Array.isArray(s.hour) || !s.hour.every(Number.isFinite)) throw new Refused(`The record of earlier requests is damaged, so the limits can't be kept: ${this.file}. Delete it once nothing has asked ${this.service} for an hour.`);
    return s;
  }
  #share(s) { const tmp = `${this.file}.${process.pid}`; writeFileSync(tmp, JSON.stringify(s)); renameSync(tmp, this.file); }

  // One request over the wire: allowed, paid for, in turn, and what it says about waiting remembered for everyone.
  async #once(url, init) {
    if (url.protocol !== 'https:' || url.port || url.username || !SERVICES[this.service].hosts.includes(url.hostname)) throw new Refused(`${url.origin} is not on ${this.service}'s list.`);
    return this.#turn(async () => {
      if (this.sent >= this.budget) throw new Refused(`The budget of ${this.budget} request${this.budget === 1 ? '' : 's'} is spent.`);
      const s = this.#shared(), wait = Math.max(s.next, s.until) - Date.now();
      s.hour = s.hour.filter(t => t > Date.now() - 3600_000);
      if (s.hour.length >= HOURLY) throw new Refused(`This machine has asked ${this.service} ${HOURLY} times in the last hour. Try later.`);
      if (wait > this.patience) throw new Refused(`${this.service} asked for a break of another ${Math.ceil(wait / 1000)} s. Try later.`);
      if (wait > 0) await pause(wait);
      // counted before it is sent: a request that fails was still made
      this.sent++;
      s.hour.push(Date.now());
      s.next = Date.now() + this.gap;
      this.#share(s);
      const entry = { method: init.method, url: redactUrl(url), status: 0 };
      this.log.push(entry);
      const res = await fetch(this.locate(url), { ...init, redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(20_000) });
      entry.status = res.status;
      const after = res.headers.get('retry-after'), seconds = after == null ? NaN : Number.isNaN(+after) ? (Date.parse(after) - Date.now()) / 1000 : +after;
      const reset = +(res.headers.get('x-ratelimit-reset') ?? NaN) - Date.now() / 1000, left = res.headers.get('x-ratelimit-remaining');
      const turnedAway = res.status === 429 || res.status === 503, low = left != null && +left <= 5;
      const told = Math.max(seconds > 0 ? seconds : 0, reset > 0 && (turnedAway || low) ? reset : 0);
      const hold = told || (turnedAway || low ? 60 : 0); // it didn't say how long: a minute, which is how they count
      if (hold) s.until = Math.max(s.until, Date.now() + hold * 1000);
      s.next = Date.now() + this.gap; // from the answer, so a slow one isn't followed at once
      this.#share(s); // before the body, which may never arrive whole
      const text = await res.text();
      s.next = Date.now() + this.gap;
      this.#share(s);
      return { res, text };
    });
  }

  /** Asks one thing: { url, query?, variables? }. Follows at most three redirects and tries once more after a refusal. */
  async ask({ url, query, variables = {} }) {
    if (this.#lost) throw new Refused('Stopped after an earlier failure.');
    const why = refusal({ service: this.service, url, query, variables });
    if (why) throw new Refused(`Not sent: ${why}.`);
    const init = query !== undefined
      ? { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query, variables }) }
      : { method: 'GET', headers: { Accept: 'application/vnd.api+json, application/json' } };
    let at = new URL(url), retried = false;
    for (let hops = 0; ;) {
      const { res, text } = await this.#once(at, init);
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        if (++hops > 3) throw new Refused('More than three redirects.');
        at = new URL(res.headers.get('location'), at);
        continue;
      }
      if ((res.status === 429 || res.status >= 500) && !retried) { retried = true; continue; } // its turn comes after the wait it was given
      if (res.status === 429 || res.status >= 500) { this.#lost = true; throw new Refused(`${this.service} answered ${res.status} twice. Stopping.`); }
      return { status: res.status, headers: Object.fromEntries(res.headers), text };
    }
  }
}
