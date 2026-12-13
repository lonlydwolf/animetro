// No secret is written down, however the text around it is put together, and other text is left alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspect } from 'node:util';
import { importAnswer } from '../support/recordings.mjs';
import { redactJson, redactText, redactUrl } from '../support/redact.mjs';

// Every way text can give a secret to a name. The word s3cret comes last, or after something easily taken for the end.
const j = JSON.stringify;
const WAYS = n => [
  // as it is, quoted, and half quoted
  `${n}=s3cret`, `${n} = s3cret`, `${n}:= s3cret`, `${n} => s3cret`, `${n}: "s3cret"`, `${n}: 's3cret'`, `${n}: \`s3cret\``, `${n}: """s3cret"""`, `${n}: "pre s3cret`, `${n}: """a\ns3cret`, `${n}=""s3cret""`, `${n}:'a'\\''s3cret'`, `${n}: "a" + "s3cret"`,
  // with quotes of its own, as JSON, and as JSON in JSON
  `${n}: "a\\" s3cret"`, `${n}: """a "b" s3cret"""`, `${n}: """a \\""" s3cret"""`, j({ [n]: 'a" s3cret' }), j({ [n]: 'a\\" s3cret' }), j(j({ [n]: 'a" s3cret\\' })), j(j(j({ [n]: 'a" s3cret' }))), j(j({ q: `{ M(${n}: """a \\""" s3cret""") }` })),
  // as a typed variable, an address and several at once
  `${n}: string = "s3cret"`, `$${n}: String = "s3cret"`, `x[${n}]=s3cret`, `a=1&${n}=s3cret&b=2 ${n}: "s3cret" ${n}=s3cret`,
  // encoded, once and more
  encodeURIComponent(j({ [n]: 's3cret' })), encodeURI(j({ [n]: 'a s3cret' })), encodeURIComponent(encodeURIComponent(`${n}=s3cret`)), `${n}%20=%20s3cret`, `${n}\\u003ds3cret`, `\\u0022${n}\\u0022:\\u0022a\\u0022s3cret`, `"${n}":"a\\u0022 s3cret"`,
  `${n}: \\u0022a s3cret\\u0022`, `${n}=%22a s3cret%22`, `"${n}":"a\\\\u0022 s3cret"`, `${n}%3D["a%5D", "s3cret"]`,
];
const CLEAR = n => [`${n}: ["a]", "s3cret"]`, `${n}: {"v": "s3cret"}`, `${n}: s3cret`, `${n}:\n  s3cret`, `--${n} s3cret`, `invalid ${n} "s3cret"`]; // only for a name that can't mean anything else
// The same in color, as a terminal's test output has it: each word, quote and sign with codes of its own around it.
const colored = (text, start = '\x1b[32m', end = '\x1b[39m') => text.replace(/[\w-]+|\\*["'`]+|[:=>]+/g, part => `${start}${part}${end}`);

test('a secret is hidden to its very end, however text gives it', () => {
  for (const name of ['access_token', 'accessToken', 'refresh_token', 'token', 'session_token', 'client_id', 'clientSecret', 'device_code', 'user_code', 'api_key', 'simkl-api-key', 'password', 'email', 'authorization', 'Cookie', 'pin', 'code', 'state', 'key']) {
    for (const said of [...WAYS(name), ...(/^(code|state|key)$/.test(name) ? [] : CLEAR(name))]) {
      const clean = redactText(`before ${said}`);
      assert.doesNotMatch(clean, /s3cret/, said);
      assert.match(clean, /^before .*\[redacted\]/s, said);
      if (!/%|\\u/.test(said)) for (const text of [colored(said), colored(said, '\\u001b[1;32m', '\\u001b[0m'), colored(said, '\u200b', '')]) assert.doesNotMatch(redactText(text), /s3cret/, j(text));
    }
  }
  for (const said of ['https://me:s3cret@x.example/', 'Bearer s3cret', 'Bearer%20s3cret', 'Authorization: Basic a s3cret', 'Cookie: a="b"; c=s3cret', '"\\u0074oken": "s3cret"', '%74oken=s3cret', '%2574oken=s3cret', 'Bearer s3cret token:']) assert.doesNotMatch(redactText(said), /s3cret/, said);
});
test('nor does one get by in text inside text inside text', () => {
  let seed = 7;
  const pick = list => { seed = (seed * 48271) % 2147483647; return list[seed % list.length]; };
  const PARTS = ['a', ' ', '"', "'", '`', '\\', ',', '}', ']', '{', '[', ':', '=', '&', '\n', '%', '#', '/', '"""', '\u00e9', ''];
  const GIVES = [(n, v) => j({ a: 1, [n]: v, b: 2 }), (n, v) => inspect({ [n]: v }), (n, v) => inspect({ [n]: v }, { colors: true }), (n, v) => `{ M(${n}: ${j(v)}) { id } }`, (n, v) => `${n}=${encodeURIComponent(v)}&x=1`, (n, v) => `https://x.example/?${new URLSearchParams({ [n]: v })}`, (n, v) => j({ x: [{ [n]: [v, v] }] }, null, 1)];
  const INSIDE = [s => s, s => j({ query: s }), s => j([s, s]), s => encodeURIComponent(s), s => encodeURI(s), s => `error: ${s} at x`, s => inspect({ s }), s => inspect({ s }, { colors: true })];
  for (let i = 0; i < 20_000; i++) {
    const value = `${pick(PARTS)}${pick(PARTS)}${pick(PARTS)}${pick(PARTS)}S3CRET${pick(PARTS)}`;
    const text = [1, 2, 3].reduce(s => pick(INSIDE)(s), pick(GIVES)(pick(['token', 'simkl-api-key', 'client_id', 'code', 'Authorization']), value));
    assert.doesNotMatch(redactText(text), /S3CRET/, text);
  }
});
test('text without one stays as it is', () => {
  for (const plain of ['query($token: String, $ids: [Int]) { x }', 'the code: 500, state: ok', 'status=200 episode: 12', 'Unexpected token \'<\', "<!DOCTYPE "... is not valid JSON', '100% of %E3%81%82 at https://s4.anilist.co/%5Ba%5D.png?x=%22', 'keyboard: "a" monkey="b"', 'a token was found; cookies too', '@playwright/test@1.66.0', '\x1b[32mok\x1b[39m the code: \x1b[33m500\x1b[39m']) assert.equal(redactText(plain), plain);
  assert.equal(redactText('{"access_token":"a b","id":1} Page(token: "x")'), '{"access_token":"[redacted]","id":1} Page(token: "[redacted]")');
  assert.equal(redactText('access_token=xyz&state=1&page=2'), 'access_token=[redacted]&state=[redacted]&page=2');
});
test('addresses and answers lose theirs', () => {
  assert.equal(redactUrl('https://u:p@x.example/a?client_id=1&q=2#access_token=3'), 'https://x.example/a?client_id=%5Bredacted%5D&q=2');
  assert.equal(redactUrl(`https://x.example/a?filter[token]=1&variables=${encodeURIComponent('{"token":"2"}')}&page=3`), 'https://x.example/a?filter%5Btoken%5D=%5Bredacted%5D&variables=%5Bredacted%5D&page=3');
  assert.deepEqual(redactJson({ a: [{ refresh_token: 'x', n: 1, state: 'open' }], user_code: 'y', 'token=x': 'token: """x"""' }), { a: [{ refresh_token: '[redacted]', n: 1, state: 'open' }], user_code: '[redacted]', 'token=[redacted]': 'token: """[redacted]"""' });
});
test('a long text takes no longer for what is in it', () => {
  const started = performance.now();
  for (const text of ['token '.repeat(1e5), 'token="'.repeat(1e5), `token: "${'\\'.repeat(5e5)}`, `token: [${'\\'.repeat(5e5)}`, 'token:['.repeat(5e4), `token${' '.repeat(5e5)}`, 'a-'.repeat(2e5), 'eyJ-'.repeat(1e5), `%${'25'.repeat(2e5)}`, `${'\\'.repeat(5e5)}u0022`, '\x1b]'.repeat(2e5), 'token=%22'.repeat(5e4), '\\u005c'.repeat(1e5)]) redactText(text);
  assert.ok(performance.now() - started < 5_000);
});
test('a request is not kept if it so much as names one, and an answer is kept without it', () => {
  const ask = more => importAnswer({ service: 'anilist', method: 'POST', url: 'https://graphql.anilist.co/', query: 'query($id: Int) { Media(id: $id) { id } }', variables: { id: 1 }, body: { data: {} }, ...more });
  for (const said of [...WAYS('token'), ...CLEAR('token'), 'the token is s3cret', 'token s3cret', '\\u0074oken s3cret']) {
    assert.throws(() => ask({ variables: { id: 1, s: said } }), /carries a token/, said);
    assert.throws(() => ask({ query: `{ Media(id: 1) { id } } # ${said}` }), /carries a token/, said);
  }
  for (const at of ['?token=s3cret', '?%2574oken=s3cret', '?%252574oken=s3cret', '?filter[token]=s3cret', 'token/s3cret']) assert.throws(() => ask({ url: `https://graphql.anilist.co/${at}` }), /carries a token/, at);
  for (const said of WAYS('token')) assert.doesNotMatch(ask({ body: { data: { Media: { description: said } } } }).reply.body, /s3cret/, said);
});
