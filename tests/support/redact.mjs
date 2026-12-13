// What may be written to a log, a report or a recording: never a token, a code, a client ID or who asked. Text is read
// from each name that means a secret to the end of its value: as it stands, and again for each layer of encoding taken
// off. Whatever any of those readings takes for a secret is hidden, so it's too much rather than too little.
export const REDACTED = '[redacted]';
// How a name that always means a secret ends: accessToken, x-api-key and session_token too. code, state and key are
// ordinary words, and mean one only where text gives them a value.
const NAME = /(?:token|secret|password|passwd|passphrase|authorization|cookie|jwt|email|api[-_]?key|private[-_]?key|client[-_]?id|session[-_]?id|(?:device|user|auth|authorization)[-_]?code|code[-_]?verifier)s?$/i;
const WHOLE = /^[-$]*pin$/i, WORD = /^[-$]*(?:code|state|key)$/i, LINE = /(?:authorization|cookies?|password|passwd|passphrase)$/i; // LINE: a value with spaces in it
const secret = name => NAME.test(name) || WHOLE.test(name);

// In a reading, SPACE and AND stand for those that were encoded: they're part of the value they're in, and don't end it.
const SPACE = '\ue000', AND = '\ue001', GAP = `(?:\\s|${SPACE}|\\\\+[nrt])*`;
const IDENTIFIER = /[\w$-]+/g, QUOTE = /\\*["'`]/y, IS = new RegExp(`\\\\*["'\`]?\\]?${GAP}[:=][=>]*${GAP}`, 'y'), APART = new RegExp(`(?:\\s|${SPACE})+`, 'y');
const TYPE = /\[*(?:String|Int|Float|ID|Boolean)\b[\]!]*(?:\s*=\s*)?/y, GIVEN = new RegExp(`(?:\\[${GAP}|\\w+\\s*=\\s*)?\\\\*["'\`]`, 'y'), MORE = /\s*(?:\+|\|\||\?\?|=)\s*(?=\S)/y;
const at = (re, text, i) => { re.lastIndex = i; return re.exec(text)?.[0] ?? ''; };

// Where the quoted text that begins at i ends: [its last character's end, the end of its closing quotes]. Inside another
// string, quotes carry backslashes, and one that belongs to the value has more than those around it. So does one after a
// value that ends in a backslash: that one is passed over too, since text inside text can't always be told apart.
function quoted(text, i) {
  const open = at(QUOTE, text, i), depth = open.length - 1, quote = open[depth], marks = open.repeat(text.startsWith(open.repeat(3), i) ? 3 : 1), from = i + marks.length;
  for (let j = text.indexOf(quote, from); j >= 0; j = text.indexOf(quote, j + 1)) {
    let slashes = 0;
    while (j - slashes > from && text[j - slashes - 1] === '\\') slashes++;
    if (slashes < depth) return [j - slashes, j - slashes]; // the text around it ends here
    if (slashes === depth && text.startsWith(marks, j - depth)) return [j - depth, j - depth + marks.length];
  }
  return [text.length, text.length];
}

// The stretches [from, to] of one reading that are a secret's.
function* secrets(text) {
  const ends = new Map(); // an end found from one place holds for every later one before it, so a long text is read once
  const run = (re, i) => { if (!(i < (ends.get(re) ?? 0))) ends.set(re, i + at(re, text, i).length); return ends.get(re); };
  // 'a'b is one value, and so is "a" + "b", or a type and what follows its =. A list or an object has no end that's sure.
  const value = (from, name) => {
    for (let i = from; ;) {
      const quote = at(QUOTE, text, i);
      if (!quote && /[[{(]/.test(text[i]) && !text.startsWith(REDACTED, i)) return [from, text.length];
      const [end, closed] = quote ? quoted(text, i) : [];
      const to = !quote ? run(LINE.test(name) ? VALUES.line : VALUES.word, i) : closed > end ? run(VALUES.rest, closed) : closed, more = at(MORE, text, to);
      if (!more) return i === from && to === closed ? [from + at(/(\\*["'`])\1\1|\\*["'`]/y, text, from).length, end] : [from, to];
      i = to + more.length;
    }
  };
  for (const m of text.matchAll(IDENTIFIER)) {
    const [name] = m, end = m.index + name.length;
    if (!secret(name) && !WORD.test(name)) continue;
    let from = end + at(IS, text, end).length;
    if (from === end) { // --token x, or: invalid token "x", but not: unexpected token '<'
      const gap = at(APART, text, end).length;
      if (!gap || !secret(name) || !(name.startsWith('--') || (at(QUOTE, text, end + gap) && quoted(text, end + gap)[1] - end - gap > 7))) continue;
      from += gap;
    } else if (name.startsWith('$')) { // a query saying what $token is, and maybe what it is by default
      const type = at(TYPE, text, from);
      if (type && !type.includes('=')) continue;
      from += type.length;
    } else if (!secret(name) && !text.slice(end, from).includes('=') && !at(GIVEN, text, from)) continue; // the code: 500
    if (from === text.length) break;
    const found = value(from, name);
    yield found;
    if (found[1] === text.length) break;
  }
  for (const re of ALONE) for (const m of text.matchAll(re)) yield [m.index + m[1].length, m.index + m[0].length];
}
const VALUES = { word: /[^\s&]+/y, line: /[^\r\n]+/y, rest: /[^\s,;&)}\]]*/y };
// What gives itself away: a bearer token, a JWT, a name and password in an address.
const ALONE = [new RegExp(`\\b(Bearer(?:\\s|${SPACE})+)[\\w.~+/=-]+`, 'gi'), /(?<![\w-])()eyJ[\w-]+\.[\w-]+\.[\w-]*/g, /(\/\/)[^\s/@"'`]+(?=@[\w[])/g];

// Colors, and characters nobody sees: they can stand between a name and its value.
const UNSEEN = String.raw`(?:\x1b|%1b|(?<!\\)\\+(?:u001b|x1b|033|e))(?:\[[\d;:?]*[@-~]|\][^\x07\x1b\\]*(?:\x07|\x1b\\))|[\x00-\x08\x0e-\x1f\x7f\u00ad\u200b-\u200f\u2060\ufeff]`;
const CODE = '([2-7][0-9a-f]|0[9ad])', ENCODED = String.raw`(?<!\\)(\\*)(?:%${CODE}|\\(?:u00|u\{0*|x)${CODE}\}?)`;
const LAYER = new RegExp(`${UNSEEN}|${ENCODED}`, 'gi'), LAYERS = 8; // nothing honest is encoded more often

// A reading without its outer layer, \u0074oken, token\u003d and %22token%22%3A as what they stand for, and where in the
// original each of its characters came from. A quote or a backslash stays escaped, as deep as it was.
function decode({ text, starts, ends }) {
  const next = { text: '', starts: [], ends: [] };
  let done = 0;
  const copy = to => { for (let i = done; i < to; i++) { next.starts.push(starts ? starts[i] : i); next.ends.push(ends ? ends[i] : i + 1); } next.text += text.slice(done, to); };
  for (const m of text.matchAll(LAYER)) {
    copy(m.index);
    done = m.index + m[0].length;
    const code = m[2] ?? m[3], slashes = (m[1] ?? '').length;
    if (!code) continue;
    const c = String.fromCharCode(parseInt(code, 16)), read = c === '\\' ? '\\'.repeat(2 * slashes + 2) : /["'`]/.test(c) ? '\\'.repeat(2 * slashes + 1) + c : /\s/.test(c) ? SPACE : c === '&' ? AND : c;
    next.text += read;
    for (let i = 0; i < read.length; i++) { next.starts.push(starts ? starts[m.index] : m.index); next.ends.push(ends ? ends[done - 1] : done); }
  }
  if (!done) return null;
  copy(text.length);
  return next;
}
function* readings(text) {
  let reading = { text };
  yield reading;
  for (let n = 0; n < LAYERS; n++) { reading = decode(reading); if (!reading) return; yield reading; }
}
const plainly = text => { let last; for (const reading of readings(text)) last = reading.text; return last; };
const names = text => plainly(text).match(IDENTIFIER)?.some(secret) ?? false;

/** Text fit for a log: bearer tokens, JWTs, passwords in addresses, and whatever is given to a name that means a secret, hidden. */
export function redactText(input) {
  const text = String(input), found = [];
  let layers = 0;
  for (const { text: read, starts, ends } of readings(text)) {
    if (layers++ === LAYERS) return REDACTED;
    for (const [from, to] of secrets(read)) if (to > from) found.push(starts ? [starts[from], ends[to - 1]] : [from, to]);
  }
  let out = '', done = 0;
  for (const [from, to] of found.sort((a, b) => a[0] - b[0])) {
    if (from > done || !out) out += text.slice(done, from) + REDACTED;
    done = Math.max(done, to);
  }
  return out + text.slice(done);
}

/** A URL fit for a log: secret query values hidden, and no fragment or credentials. */
export function redactUrl(input) {
  const url = new URL(input);
  url.hash = '';
  url.username = url.password = '';
  for (const [k, v] of [...url.searchParams]) if (WORD.test(plainly(k)) || names(k) || redactText(v) !== v) url.searchParams.set(k, REDACTED);
  const path = redactText(url.pathname);
  if (path !== url.pathname) url.pathname = path;
  return url.href;
}

/** A copy of a JSON value with every secret-looking field hidden. A page's own "state" or "key" isn't one. */
export function redactJson(value) {
  if (Array.isArray(value)) return value.map(redactJson);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [redactText(k), secret(plainly(k)) || /^code$/i.test(plainly(k)) ? REDACTED : redactJson(v)]));
  return typeof value === 'string' ? redactText(value) : value;
}

/** Whether a request has a secret in it or so much as names one: for what is kept, where hiding it isn't enough. */
export function carriesSecret(url, query = '', variables = {}) {
  const given = JSON.stringify(variables), at = new URL(url);
  at.hash = '';
  if (redactUrl(at) !== at.href || redactText(query) !== query || JSON.stringify(redactJson(variables)) !== given) return true;
  return [at.href, query, given].some(names);
}
