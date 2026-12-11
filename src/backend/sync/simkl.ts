// Reading your Simkl library and sending it a plan. One way: AniList -> Simkl. Nothing on AniList changes and nothing
// on Simkl is removed.
// Docs: https://api.simkl.org (rules we follow: 1 write per second, batched, one request at a time).
import { sleep, exclusive, LOCK } from './turns.js';
import { KEY, get, put, syncOn, simklClient, tokens, held } from './settings.js';
import { API, access } from './login.js';
import type { LibraryRow, SimklIds, SyncPlan } from './plan.js';

const APP = 'app-name=animetro&app-version=1.0';

// Simkl allows one write per second per app and user, and suspends apps that go faster. Both run holding the
// write lock: pace() waits out the gap since the last write, wrote() records a write the moment it goes out.
// The time is shared through storage so the next tab's write waits for it too.
const GAP = 1100;
let lastWrite = 0;
async function pace(): Promise<void> {
  const last = Math.max(lastWrite, Number(get(KEY.wrote)) || 0);
  const gap = Math.min(GAP, last + GAP - Date.now()); // capped, so a bogus stored time can't stall writes
  if (gap > 0) await sleep(gap);
}
const wrote = () => { lastWrite = Date.now(); put(KEY.wrote, String(lastWrite)); };

// One retry for each kind of trouble: a 401 renews the token once, a 429 waits once. Waiting never renews:
// only a 401 asks for a renewal.
interface CallState { renewed?: boolean; waited?: boolean; stale?: string; hold?: boolean }
// Simkl's answer, or null when its body can't be read as JSON
async function call<T>(path: string, body?: unknown, { renewed = false, waited = false, stale, hold = false }: CallState = {}): Promise<T | null> {
  const attempt = async () => {
    // 1. credentials, renewing if due (may wait for the renewal lock and the network)
    const token = hold ? held() : await access(stale);
    // 2. the write gap, timed from now, after any renewal, so a slow renewal can't use up the wait
    if (body) await pace();
    // 3. check again after the last wait: a disconnect or turn-off during any of them sends nothing. From here
    // on nothing awaits until fetch(), so the write time is recorded the moment the request goes out.
    const client = simklClient();
    if (!syncOn() || !client || tokens()?.access !== token) throw new Error('Connect Simkl first.');
    if (body) wrote();
    const res = await fetch(`${API}${path}${path.includes('?') ? '&' : '?'}client_id=${encodeURIComponent(client)}&${APP}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }).catch(() => { throw new Error("Couldn't reach Simkl. Check your connection."); });
    return { res, token };
  };
  const { res, token } = await (body ? exclusive(LOCK.write, attempt) : attempt());
  if (res.status === 401 && !renewed) return call<T>(path, body, { renewed: true, waited, stale: token });
  if (res.status === 429 && !waited) {
    await sleep(Math.min(Number(res.headers.get('Retry-After')) || 10, 60) * 1000);
    return call<T>(path, body, { renewed, waited: true, hold: true });
  }
  if (!res.ok) throw new Error(`Simkl answered ${res.status}. Nothing after this point was sent.`);
  return (res.json() as Promise<T>).catch(() => null);
}

// Your anime on Simkl, every status.
export const simklLibrary = (): Promise<LibraryRow[]> => call<{ anime?: LibraryRow[] } | null>('/sync/all-items/anime').then(d => d?.anime || []);

// Sends a plan in batches of 50, one write per second. Returns what Simkl couldn't match.
interface NotFound { not_found?: Partial<Record<'anime' | 'shows' | 'movies', { ids?: SimklIds }[]>> }
export async function send(p: Pick<SyncPlan, 'history' | 'list' | 'ratings'>, onProgress: (done: number, of: number) => void = () => {}): Promise<Set<number>> {
  const batches = (path: string, items: unknown[]) => Array.from({ length: Math.ceil(items.length / 50) }, (_, i): [string, { anime: unknown[] }] => [path, { anime: items.slice(i * 50, i * 50 + 50) }]);
  const jobs = [...batches('/sync/history', p.history), ...batches('/sync/add-to-list', p.list), ...batches('/sync/ratings', p.ratings)];
  const missing = new Set<number>();
  for (const [i, [path, body]] of jobs.entries()) {
    const r = await call<NotFound | null>(path, body);
    for (const k of ['anime', 'shows', 'movies'] as const) for (const x of r?.not_found?.[k] || []) if (x.ids?.anilist) missing.add(+x.ids.anilist);
    onProgress(i + 1, jobs.length);
  }
  return missing;
}
