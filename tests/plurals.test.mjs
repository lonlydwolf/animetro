// "1 episodes": a number in front of a plural has to allow for one. Reads every text the scripts put together and asks
// for plural() or count() (frontend/shell/labels.ts), or a condition on that number around it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';

const NOUNS = 'changes|days|districts|episodes|friends|genres|hours|lines|minutes|months|people|picks|pulls|ratings|scores|seasons|seconds|shows|spin-offs|stations|stops|stubs|themes|tickets|titles|users|versions|votes|weeks|years';
const COUNTED = new RegExp(`^(?:<[^>]*>|\\s)*(?:${NOUNS})\\b`);
// Can't be one, though the text itself doesn't show it: `file: number`, and why.
const FINE = {
  'backend/episodes/recap.ts: days': 'one day is "yesterday", above it',
  'backend/episodes/recap.ts: Math.round(days / 7)': 'less than two weeks is said in days, above it',
  'backend/episodes/recap.ts: Math.round(days / 30.4)': 'less than two months is said in weeks, above it',
  'backend/episodes/recap.ts: Math.round(days / 365)': 'less than two years is said in months, above it',
  'backend/library/odds.ts: g': 'a genre, not a number',
  'frontend/anime/anime.ts: o.from': 'no odds with fewer than MIN_HISTORY shows (backend/library/odds.ts)',
  'frontend/history/album.ts: s.route.stops': "a route of one is `single` (backend/history/stubs.ts)",
  'frontend/jingles/quiz.ts: STOPS': 'a fixed number',
  'frontend/jingles/quiz.ts: CLIP': 'a fixed number',
  'frontend/jingles/quiz.ts: pool.length.toLocaleString()': 'the quiz only opens with four shows or more',
  'frontend/map/draw.ts: l.total': 'My map draws a line of one stop as a link, not as a map',
  'frontend/watch-order/line.ts: total.stops.n': 'the same number as it.count.stops, which is checked beside it',
  'frontend/profile/pass.ts: (s.minutesWatched / 1440).toFixed(1)': 'with a decimal: 1.0 days',
};

/** The counts in a script that are followed by a plural whatever they are, as [line, number, text]. */
function unguarded(source) {
  const tree = ts.createSourceFile('x.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS), found = [];
  const plain = node => node.getText().replace(/\s|\.toLocaleString\(\)$/g, '').replace(/^\((.*?)(\?\?0)?\)$/, '$1');
  const holds = { '>': (a, b) => a > b, '>=': (a, b) => a >= b, '<': (a, b) => a < b, '<=': (a, b) => a <= b, '===': (a, b) => a === b, '!==': (a, b) => a !== b };
  // whether the count can't be one where the condition is true (or false: is)
  const rulesOut = (c, count, is) => {
    if (ts.isParenthesizedExpression(c)) return rulesOut(c.expression, count, is);
    if (ts.isPrefixUnaryExpression(c) && c.operator === ts.SyntaxKind.ExclamationToken) return rulesOut(c.operand, count, !is);
    if (!ts.isBinaryExpression(c)) return false;
    const how = c.operatorToken.getText(), sides = [c.left, c.right];
    if (how === '&&' || how === '||') return sides[(how === '&&') === is ? 'some' : 'every'](s => rulesOut(s, count, is));
    const one = sides.map(s => (ts.isNumericLiteral(s) ? Number(s.text) : plain(s) === plain(count) ? 1 : NaN));
    return how in holds && sides.some(ts.isNumericLiteral) && !one.some(Number.isNaN) && holds[how](...one) !== is;
  };
  const guarded = (node, count) => {
    for (let n = node; n.parent; n = n.parent) {
      const p = n.parent;
      if (ts.isConditionalExpression(p) && n !== p.condition && rulesOut(p.condition, count, n === p.whenTrue)) return true;
      if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && n === p.right && rulesOut(p.left, count, true)) return true;
      if (ts.isIfStatement(p) && n !== p.expression && rulesOut(p.expression, count, n === p.thenStatement)) return true;
      if (ts.isFunctionLike(p)) return false;
    }
    return false;
  };
  const check = (count, after, node) => {
    if (!COUNTED.test(after) || guarded(node, count)) return;
    found.push([tree.getLineAndCharacterOfPosition(count.getStart()).line + 1, count.getText(), after.trim().slice(0, 30)]);
  };
  const visit = n => {
    if (ts.isTemplateExpression(n)) for (const s of n.templateSpans) check(s.expression, s.literal.text, n);
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken && ts.isStringLiteralLike(n.right)) check(n.left, n.right.text, n);
    ts.forEachChild(n, visit);
  };
  visit(tree);
  return found;
}

const src = new URL('../src/', import.meta.url);
test('a number is never followed by a plural that forgets about one', () => {
  const files = readdirSync(src, { recursive: true }).map(String).filter(f => f.endsWith('.ts'));
  assert.ok(files.length > 80);
  const found = files.flatMap(f => unguarded(readFileSync(new URL(f, src), 'utf8')).map(([line, count, text]) => ({ key: `${f}: ${count}`, said: `src/${f}:${line}: \${${count}} ${text}` })));
  assert.deepEqual(found.filter(x => !(x.key in FINE)).map(x => x.said), []);
  assert.deepEqual(Object.keys(FINE).filter(k => !found.some(x => x.key === k)), [], 'no longer needed in FINE');
});

test('the check sees what it is for, and accepts what allows for one', () => {
  const found = code => unguarded(code).length;
  for (const bad of ['`${n} episodes`', '`<b>${n.toLocaleString()}</b> stops`', "n + ' users'", 'm ? `${n} episodes` : ``', 'm === 1 ? `` : `${n} episodes`', 'q.length > 1 ? `${q.length - 1} stops` : ``', 'n > 0 && `${n} stops`', 'n === 1 ? `${n} stops` : ``', 'n > 1 || m ? `${n} stops` : ``']) assert.equal(found(bad), 1, bad);
  for (const good of ['`${n} ${plural(n, "episode")}`', '`${count(n, "stop")}`', 'n === 1 ? `one stop` : `${n} stops`', 'n > 1 && `${n} stops`', 'm && n >= 2 ? `${n.toLocaleString()} stops` : ``', '!(n < 2) && `${n} stops`', '`${n} stop${n === 1 ? "" : "s"}`', '`${name} episodes only`.length > 1 && 0']) assert.equal(found(good), good.startsWith('`${name}') ? 1 : 0, good);
});
