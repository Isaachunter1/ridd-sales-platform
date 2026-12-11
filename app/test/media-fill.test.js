// "Fill the cheapest first" on the Media calendar's month view. The app is one bundle with no module exports, so this
// reads the pure function straight out of the source file.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../src/integrations/marketing-plan.js'), 'utf8');
const a = src.indexOf('function mkpFillCheapest('), b = src.indexOf('function mkpSavePlan(');
const fill = new Function(src.slice(a, b) + ';return mkpFillCheapest;')();

test('fills cheapest first, up to each ceiling', () => {
  const r = fill([{ key: 'a', cpj: 300, cur: 0, cap: 4000 }, { key: 'b', cpj: 150, cur: 0, cap: 5000 }, { key: 'c', cpj: 200, cur: 0, cap: 3000 }], 10000);
  assert.deepStrictEqual(r.amounts, { b: 5000, c: 3000, a: 2000 }); assert.strictEqual(r.left, 0);
});
test('channels with no ceiling or no cost per job keep what they have, out of the pool first', () => {
  const r = fill([{ key: 'a', cpj: 100, cur: 500, cap: 9000 }, { key: 'keep', cpj: 50, cur: 2000, cap: 0 }, { key: 'nocpj', cpj: null, cur: 1000, cap: 5000 }], 6000);
  assert.deepStrictEqual(r.amounts, { a: 3000 }); assert.strictEqual(r.left, 0);
});
test('money left over when every ceiling is reached stays unplaced', () => {
  const r = fill([{ key: 'a', cpj: 100, cur: 0, cap: 1000 }, { key: 'b', cpj: 200, cur: 0, cap: 1500 }], 6000);
  assert.deepStrictEqual(r.amounts, { a: 1000, b: 1500 }); assert.strictEqual(r.left, 3500);
});
test('never places a negative amount when the kept channels already exceed the pool', () => {
  const r = fill([{ key: 'a', cpj: 100, cur: 800, cap: 1000 }, { key: 'keep', cpj: null, cur: 5000, cap: 0 }], 4000);
  assert.deepStrictEqual(r.amounts, { a: 0 }); assert.strictEqual(r.left, -1000);
});
test('placed total never exceeds the pool', () => {
  for (let s = 1; s < 200; s++) { const it = [0, 1, 2, 3, 4].map(k => ({ key: 'k' + k, cpj: (s * (k + 3)) % 7 ? 50 + (s * 37 * (k + 1)) % 400 : null, cur: (s * 911 * (k + 1)) % 3000, cap: (s + k) % 3 ? (s * 131 * (k + 2)) % 6000 : 0 }));
    const pool = (s * 977) % 20000, r = fill(it, pool), set = Object.values(r.amounts).reduce((x, y) => x + y, 0), kept = it.filter(x => !(x.key in r.amounts)).reduce((x, y) => x + y.cur, 0);
    assert.ok(set <= Math.max(0, pool - kept) + 1e-6); assert.ok(Math.abs(pool - kept - set - r.left) < 1e-6); for (const x of it) if (x.key in r.amounts) assert.ok(r.amounts[x.key] <= x.cap && r.amounts[x.key] >= 0); }
});
