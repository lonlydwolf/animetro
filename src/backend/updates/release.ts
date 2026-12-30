// What GitHub says about a release, read as untrusted: a version is three numbers or nothing, the links are made here and
// not taken from the answer, and the notes come out as plain lines of text. No DOM, no network.
export interface Release { version: string; notes: string }

const NUMBER = '(0|[1-9]\\d{0,5})', VERSION = new RegExp(`^${NUMBER}\\.${NUMBER}\\.${NUMBER}$`);
const at = (path: string): string => `https://github.com/lonlydwolf/animetro/releases/${path}`;
const LONGEST = 20_000; // characters of notes: more than any release has had

export const pageOf = (version: string): string => at(`tag/v${version}`);
export const dmgOf = (version: string): string => at(`download/v${version}/Animetro-${version}-macOS.dmg`); // macos/package.sh names it

// Is version a newer than b? No if either isn't three numbers.
export function newer(a: string, b: string): boolean {
  const x = VERSION.exec(a)?.slice(1).map(Number), y = VERSION.exec(b)?.slice(1).map(Number);
  if (!x || !y) return false;
  const i = x.findIndex((n, j) => n !== y[j]);
  return i >= 0 && x[i]! > y[i]!; // i is a place in both: each has three numbers
}

// A release people can install: published, not a prerelease, and with its .dmg. Null for anything else.
export function readRelease(answer: unknown): Release | null {
  if (!isRecord(answer) || answer['draft'] !== false || answer['prerelease'] !== false) return null;
  const tag = answer['tag_name'], body = answer['body'], assets = answer['assets'];
  if (typeof tag !== 'string' || !tag.startsWith('v') || !VERSION.test(tag.slice(1)) || !Array.isArray(assets)) return null;
  const version = tag.slice(1);
  if (!assets.some(a => isRecord(a) && a['browser_download_url'] === dmgOf(version))) return null;
  return { version, notes: typeof body === 'string' ? body.slice(0, LONGEST) : '' };
}
export const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;

export interface Line { kind: 'heading' | 'item' | 'text'; text: string }

// The notes' Markdown as lines to show as text. How to install comes last in every release (macos/release.mjs) and is
// left out: the release's page has it. What isn't understood stays as it was written.
export function noteLines(notes: string): Line[] {
  const lines: Line[] = [];
  for (const raw of notes.split(/\r?\n/)) {
    if (/^## Install\s*$/.test(raw)) break;
    const [, mark = '', rest = ''] = /^\s*(#{1,6}\s|[-*]\s)?(.*)$/.exec(raw) ?? [];
    const text = plain(rest);
    if (text) lines.push({ kind: mark.startsWith('#') ? 'heading' : mark ? 'item' : 'text', text });
  }
  return lines;
}
// Without bold and code marks and link addresses, nor the characters that make text read in another order than it's written.
const plain = (s: string): string => s.replace(/\[([^[\]]*)\]\([^()]*\)/g, '$1').replace(/\*\*|`/g, '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
