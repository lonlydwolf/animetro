// Asking whether a newer version is out, and remembering the answer, so the next page can say so without asking again.
import { canBeOutdated, latestRelease } from '../../platform/latest-release.js';
import { store } from '../../platform/storage.js';
import { isRecord, newer, readRelease, type Release } from './release.js';

const KEY = 'animetro.update'; // { next: when the quiet check may ask again, release: the newer one it found, if any }
const HOUR = 36e5, DAY = 24 * HOUR;

function saved(): { next: number; release: Release | null } {
  let v: unknown;
  try { v = JSON.parse(store.get(KEY) ?? 'null'); } catch {}
  if (!isRecord(v)) return { next: 0, release: null };
  const { next, release: r } = v;
  return {
    next: typeof next === 'number' ? next : 0,
    release: isRecord(r) && typeof r['version'] === 'string' && typeof r['notes'] === 'string' ? { version: r['version'], notes: r['notes'] } : null,
  };
}

// Whether it could be kept: storage may be refused.
function remember(wait: number, release: Release | null): boolean {
  const v = JSON.stringify({ next: Date.now() + wait, release });
  store.set(KEY, v);
  return store.get(KEY) === v;
}

// The newer release an earlier check found, or null: also once this version has caught up with it.
export function knownUpdate(current: string): Release | null {
  const { release } = saved();
  return canBeOutdated() && release && newer(release.version, current) ? release : null;
}

// Asks now, whenever the last check was. The newer release, or null when there is none; rejects when GitHub didn't
// answer, or with nothing that can be read as a release. What an earlier check found then stays known.
export async function checkNow(current: string): Promise<Release | null> {
  remember(HOUR, saved().release); // before it asks: a page opened meanwhile doesn't ask too, and one that fails isn't tried again at once
  const release = readRelease(await latestRelease());
  if (!release) throw new Error("GitHub's answer isn't a release");
  const found = newer(release.version, current) ? release : null;
  remember(DAY, found);
  return found;
}

// The check nobody asked for, when a page opens: at most once a day, or an hour after one that failed, and it never says
// why it found nothing. If the last time can't be kept, it doesn't ask at all: it would on every page.
export async function checkQuietly(current: string): Promise<Release | null> {
  const { next, release } = saved(), wait = next - Date.now();
  if (!canBeOutdated() || (wait > 0 && wait <= DAY + HOUR)) return null; // much longer than a day: the clock was changed
  if (!remember(HOUR, release)) return null;
  return checkNow(current).catch(() => null);
}
