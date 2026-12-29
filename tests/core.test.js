const assert = require('node:assert');
const C = require('../core.js');
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const near = (a, b, eps, msg) => { assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`); n++; };

// parse CSV with quotes + TSV + headerless
let t = C.parseTable('姓名,分数\n"张,三",5\n李四,4');
assert.deepStrictEqual(t.headers, ['姓名', '分数']); n++;
assert.strictEqual(t.rows[0][0], '张,三'); n++;
t = C.parseTable('Q1\tQ2\n1\t2\n3\t4');
assert.deepStrictEqual(t.rows, [['1', '2'], ['3', '4']]); n++;
t = C.parseTable('1,2\n3,4\n5,5');
assert.deepStrictEqual(t.headers, ['Q1', 'Q2']); n++;
assert.strictEqual(t.rows.length, 3); n++;

// classify: text options / likert / duration / meta
const demo = C.demoTable();
const cols = C.classifyColumns(demo.headers, demo.rows);
assert.strictEqual(cols[0].kind, 'meta'); n++;
assert.strictEqual(cols[2].kind, 'duration'); n++;
assert.strictEqual(cols[4].kind, 'option'); n++;
assert.strictEqual(cols[4].selected, true); n++;
assert.strictEqual(cols[4].dimension, '学习投入'); n++;
assert.strictEqual(cols[8].dimension, '校园满意'); n++;
// option re-basing: 同意=4 in 5-point set even though 3-point set also contains it
assert.strictEqual(C.cellScore(cols[4], '同意'), 4); n++;
assert.strictEqual(C.cellScore(cols[4], 'A.非常同意'), 5); n++;

// alpha: identical items -> 1; known small case computed by hand
near(C.cronbach([[1, 1], [2, 2], [3, 3], [4, 4], [5, 5]]), 1, 1e-12, 'identical alpha');
near(C.cronbach([[1, 2], [2, 3], [3, 4], [4, 5]]), 1, 1e-12, 'shifted alpha');
// items: var each = 5/3? x=[1,2,3,4] var=1.6667, y=[2,1,4,3] var=1.6667, total=[3,3,7,7] var=5.3333
// alpha = 2*(1-3.3333/5.3333)=0.75
near(C.cronbach([[1, 2], [2, 1], [3, 4], [4, 3]]), 0.75, 1e-9, 'hand alpha');
assert.strictEqual(C.cronbach([[1], [2], [3]]), null); n++;

// matrix inverse / determinant
const inv = C.invertMatrix([[2, 0], [0, 4]]);
near(inv[0][0], 0.5, 1e-12, 'inv'); near(inv[1][1], 0.25, 1e-12, 'inv2');
near(C.determinant([[1, 2], [3, 4]]), -2, 1e-12, 'det');
assert.strictEqual(C.invertMatrix([[1, 2], [2, 4]]), null); n++;

// KMO analytic: equicorrelated p=3 r=0.5 -> partial=1/3 -> KMO=0.75/(0.75+1/3)=0.6923
const R = [[1, .5, .5], [.5, 1, .5], [.5, .5, 1]];
near(C.kmoFromCorr(R).kmo, 0.75 / (0.75 + 1 / 3), 1e-9, 'kmo equicorr');
// Bartlett on identity: chi2=0 p=1
const b0 = C.bartlett([[1, 0], [0, 1]], 50);
near(b0.chi2, 0, 1e-9, 'bartlett identity chi2'); near(b0.p, 1, 1e-9, 'bartlett identity p');
// chi-square survival known: df=2, x=5.991 -> p=0.05 ; df=1 x=3.841 -> 0.05
near(C.gammaincc(1, 5.991 / 2), 0.05, 0.001, 'chi2 df2');
near(C.gammaincc(0.5, 3.841 / 2), 0.05, 0.001, 'chi2 df1');
near(C.gammaincc(5, 18.307 / 2), 0.05, 0.001, 'chi2 df10');

// duration parsing
assert.strictEqual(C.parseDuration('90'), 90); n++;
assert.strictEqual(C.parseDuration('1分30秒'), 90); n++;
assert.strictEqual(C.parseDuration('01:30'), 90); n++;
assert.strictEqual(C.parseDuration('1:02:03'), 3723); n++;
assert.strictEqual(C.parseDuration('abc'), null); n++;

// full analysis on demo: reverse item must be marked to get good alpha
cols.forEach(c => { if (c.header.includes('反向')) c.reverse = true; });
const res = C.analyze(demo.headers, demo.rows, cols, {});
ok(!res.error, 'demo analyze');
ok(res.alpha > 0.7 && res.alpha <= 1, 'demo alpha sane: ' + res.alpha);
ok(res.kmo > 0.5 && res.kmo <= 1, 'demo kmo sane: ' + res.kmo);
ok(res.bartlett && res.bartlett.p < 0.001, 'demo bartlett sig');
assert.strictEqual(res.dimensions.length, 2); n++;
ok(res.flaggedCount >= 2, 'straight-liners flagged: ' + res.flaggedCount);
ok(res.respondents[12].flags.includes('全选同一项'), 'row12 straight-line');
ok(res.respondents[33].flags.includes('有缺失'), 'row33 missing');
// excluding flagged keeps alpha sane
const res2 = C.analyze(demo.headers, demo.rows, cols, { excludeFlagged: true });
ok(res2.usableCount < res.usableCount, 'exclude reduces n');
ok(res2.alpha > 0.7, 'alpha after exclude');
// without reverse marking alpha must drop (proves reverse logic matters)
cols.forEach(c => { c.reverse = false; });
const res3 = C.analyze(demo.headers, demo.rows, cols, {});
ok(res3.alpha < res.alpha - 0.05, `reverse matters ${res3.alpha} < ${res.alpha}`);
cols.forEach(c => { if (c.header.includes('反向')) c.reverse = true; });

// report + cleaned csv
const md = C.reportMarkdown(res, { fictional: true });
ok(md.includes('Cronbach') && md.includes('虚构示例数据') && md.includes('KMO'), 'report content');
const csv = C.cleanedCsv(demo.headers, demo.rows, cols, res);
ok(csv.startsWith('\ufeff') && csv.split('\n').length === 97, 'cleaned csv rows');
ok(csv.includes('全选同一项'), 'cleaned csv flags');

// error paths
assert.ok(C.analyze(['a'], [['1']], C.classifyColumns(['a'], [['1']]), {}).error); n++;

// fuzz: random likert matrices, invariants hold
let seed = 42;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
for (let trial = 0; trial < 300; trial++) {
  const nR = 10 + Math.floor(rand() * 60), k = 2 + Math.floor(rand() * 8);
  const trait = Array.from({ length: nR }, () => rand() * 2 - 1);
  const matrix = trait.map(tr => Array.from({ length: k }, () =>
    Math.max(1, Math.min(5, Math.round(3 + tr * 1.2 + (rand() * 2 - 1))))));
  const a = C.cronbach(matrix);
  if (a !== null) ok(a <= 1 + 1e-9 && isFinite(a), 'fuzz alpha bound');
  const Rm = C.correlationMatrix(matrix);
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++)
    ok(Math.abs(Rm[i][j]) <= 1 + 1e-9 && Math.abs(Rm[i][j] - Rm[j][i]) < 1e-9, 'fuzz corr');
  const km = C.kmoFromCorr(Rm);
  if (km && km.kmo !== null) ok(km.kmo >= 0 && km.kmo <= 1, 'fuzz kmo range');
}

console.log(`core.test.js: ${n} assertions passed; demo alpha=${res.alpha.toFixed(3)} kmo=${res.kmo.toFixed(3)} flagged=${res.flaggedCount}`);
