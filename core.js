/* SurveyLab core: pure functions, no DOM. Works in browser + Node tests. */
(function (root) {
  'use strict';

  // ---------- parsing ----------
  function parseTable(text) {
    const src = String(text || '').replace(/\r\n?/g, '\n').trim();
    if (!src) return { headers: [], rows: [] };
    const firstLine = src.split('\n')[0];
    const delim = firstLine.includes('\t') ? '\t' : (firstLine.split(';').length > firstLine.split(',').length ? ';' : ',');
    const table = [];
    let row = [], cell = '', inQ = false;
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (inQ) {
        if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else inQ = false; }
        else cell += c;
      } else if (c === '"') inQ = true;
      else if (c === delim) { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); cell = ''; table.push(row); row = []; }
      else cell += c;
    }
    row.push(cell); table.push(row);
    const clean = table.filter(r => r.some(v => String(v).trim() !== ''));
    if (!clean.length) return { headers: [], rows: [] };
    const width = Math.max(...clean.map(r => r.length));
    clean.forEach(r => { while (r.length < width) r.push(''); });
    // header detection: first row mostly non-numeric while second row has numbers/text options
    const numericRatio = r => r.filter(v => v.trim() !== '' && isFinite(Number(v))).length / Math.max(1, r.filter(v => v.trim() !== '').length);
    let headers, rows;
    if (clean.length > 1 && numericRatio(clean[0]) < 0.5) { headers = clean[0].map((h, i) => h.trim() || ('列' + (i + 1))); rows = clean.slice(1); }
    else { headers = clean[0].map((_, i) => 'Q' + (i + 1)); rows = clean; }
    // de-duplicate header names
    const seen = {};
    headers = headers.map(h => { if (seen[h]) { seen[h]++; return h + ' (' + seen[h] + ')'; } seen[h] = 1; return h; });
    return { headers, rows: rows.map(r => r.map(v => String(v).trim())) };
  }

  // ---------- text option -> score mapping (Chinese questionnaire exports) ----------
  const OPTION_SETS = [
    ['非常不同意', '不同意', '一般', '同意', '非常同意'],
    ['完全不同意', '比较不同意', '不确定', '比较同意', '完全同意'],
    ['很不满意', '不满意', '一般', '满意', '很满意'],
    ['非常不满意', '不满意', '一般', '满意', '非常满意'],
    ['从不', '很少', '有时', '经常', '总是'],
    ['从未', '偶尔', '有时', '经常', '总是'],
    ['完全不符合', '比较不符合', '不确定', '比较符合', '完全符合'],
    ['很不符合', '不符合', '一般', '符合', '很符合'],
    ['不同意', '中立', '同意'],
    ['不满意', '一般', '满意'],
    ['否', '是'],
    ['没有', '有'],
  ];
  const OPTION_SCORE = {};
  OPTION_SETS.forEach(set => set.forEach((label, i) => { if (!(label in OPTION_SCORE)) OPTION_SCORE[label] = i + 1; }));
  // labels whose score depends on set length get re-based per column in classifyColumns

  function stripOptionPrefix(v) {
    return String(v).replace(/^[A-Za-z0-9]+[.、)）:：]\s*/, '').trim();
  }

  function classifyColumns(headers, rows) {
    return headers.map((header, ci) => {
      const values = rows.map(r => r[ci]);
      const present = values.filter(v => v !== '');
      const distinct = [...new Set(present)];
      const numeric = present.filter(v => isFinite(Number(v)));
      const optionHits = present.filter(v => stripOptionPrefix(v) in OPTION_SCORE);
      const lower = header.toLowerCase();
      let kind = 'text';
      if (/用时|时长|duration|耗时|答题时间/.test(lower)) kind = 'duration';
      else if (/^(序号|编号|id\b|提交|开始时间|结束时间|ip\b|来源|地址|微信|昵称|姓名|所用时间$)/.test(lower)) kind = 'meta';
      else if (present.length && optionHits.length / present.length >= 0.7) kind = 'option';
      else if (present.length && numeric.length / present.length >= 0.9 && distinct.length <= 11) kind = 'likert';
      else if (present.length && numeric.length / present.length >= 0.9) kind = 'number';
      // re-base option scores: find the set that best covers this column's labels
      let optionMap = null;
      if (kind === 'option') {
        let best = null, bestCover = -1;
        OPTION_SETS.forEach(set => {
          const cover = distinct.filter(v => set.includes(stripOptionPrefix(v))).length;
          if (cover > bestCover) { bestCover = cover; best = set; }
        });
        optionMap = {};
        best.forEach((label, i) => { optionMap[label] = i + 1; });
      }
      const nums = kind === 'likert' || kind === 'number' || kind === 'duration'
        ? present.map(Number).filter(isFinite) : [];
      return {
        index: ci, header, kind, distinct: distinct.slice(0, 12), distinctCount: distinct.length,
        missing: values.length - present.length, optionMap,
        min: nums.length ? Math.min(...nums) : null, max: nums.length ? Math.max(...nums) : null,
        selected: kind === 'likert' || kind === 'option', reverse: false,
        dimension: guessDimension(header),
      };
    });
  }

  function guessDimension(header) {
    const m = String(header).match(/^([A-Za-z\u4e00-\u9fa5]+?)[\s\-_·.]*\d+\s*[.、)）:：]?/);
    if (m && m[1].length <= 8) return m[1];
    const bracket = String(header).match(/^[【\[(（]([^】\])）]{1,10})[】\])）]/);
    if (bracket) return bracket[1];
    return '整体量表';
  }

  function cellScore(col, raw) {
    if (raw === '' || raw == null) return null;
    if (col.kind === 'option') {
      const label = stripOptionPrefix(raw);
      if (col.optionMap && label in col.optionMap) return col.optionMap[label];
      return isFinite(Number(raw)) ? Number(raw) : null;
    }
    const n = Number(raw);
    return isFinite(n) ? n : null;
  }

  // ---------- basic stats ----------
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  function variance(a) { if (a.length < 2) return 0; const m = mean(a); return a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1); }
  const sd = a => Math.sqrt(variance(a));
  function pearson(x, y) {
    if (x.length < 3) return null;
    const mx = mean(x), my = mean(y);
    let num = 0, dx = 0, dy = 0;
    for (let i = 0; i < x.length; i++) { num += (x[i] - mx) * (y[i] - my); dx += (x[i] - mx) ** 2; dy += (y[i] - my) ** 2; }
    if (dx === 0 || dy === 0) return null;
    return num / Math.sqrt(dx * dy);
  }

  // ---------- reliability / validity ----------
  function cronbach(matrix) { // rows = respondents (complete), cols = items
    const n = matrix.length, k = n ? matrix[0].length : 0;
    if (n < 3 || k < 2) return null;
    const itemVars = [];
    for (let j = 0; j < k; j++) itemVars.push(variance(matrix.map(r => r[j])));
    const totalVar = variance(matrix.map(r => r.reduce((s, v) => s + v, 0)));
    if (totalVar === 0) return null;
    return (k / (k - 1)) * (1 - itemVars.reduce((s, v) => s + v, 0) / totalVar);
  }
  function correlationMatrix(matrix) {
    const k = matrix[0].length, cols = [];
    for (let j = 0; j < k; j++) cols.push(matrix.map(r => r[j]));
    const R = [];
    for (let i = 0; i < k; i++) { R.push([]); for (let j = 0; j < k; j++) R[i].push(i === j ? 1 : (pearson(cols[i], cols[j]) ?? 0)); }
    return R;
  }
  function invertMatrix(A) {
    const n = A.length;
    const M = A.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
    for (let col = 0; col < n; col++) {
      let pivot = col;
      for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
      if (Math.abs(M[pivot][col]) < 1e-12) return null;
      [M[col], M[pivot]] = [M[pivot], M[col]];
      const d = M[col][col];
      M[col] = M[col].map(v => v / d);
      for (let r = 0; r < n; r++) {
        if (r === col) continue;
        const f = M[r][col];
        if (f !== 0) M[r] = M[r].map((v, c) => v - f * M[col][c]);
      }
    }
    return M.map(row => row.slice(n));
  }
  function determinant(A) {
    const n = A.length, M = A.map(r => [...r]);
    let det = 1;
    for (let col = 0; col < n; col++) {
      let pivot = col;
      for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
      if (Math.abs(M[pivot][col]) < 1e-14) return 0;
      if (pivot !== col) { [M[col], M[pivot]] = [M[pivot], M[col]]; det = -det; }
      det *= M[col][col];
      for (let r = col + 1; r < n; r++) {
        const f = M[r][col] / M[col][col];
        for (let c = col; c < n; c++) M[r][c] -= f * M[col][c];
      }
    }
    return det;
  }
  function kmoFromCorr(R) {
    const inv = invertMatrix(R);
    if (!inv) return null;
    const k = R.length;
    let sumR = 0, sumP = 0;
    const perItem = [];
    for (let i = 0; i < k; i++) {
      let sr = 0, sp = 0;
      for (let j = 0; j < k; j++) {
        if (i === j) continue;
        const partial = -inv[i][j] / Math.sqrt(inv[i][i] * inv[j][j]);
        sr += R[i][j] ** 2; sp += partial ** 2;
      }
      perItem.push(sr + sp === 0 ? null : sr / (sr + sp));
      sumR += sr; sumP += sp;
    }
    return { kmo: sumR + sumP === 0 ? null : sumR / (sumR + sumP), perItem };
  }
  // chi-square survival via regularized incomplete gamma (series / continued fraction)
  function gammaincc(a, x) {
    if (x < 0 || a <= 0) return NaN;
    if (x === 0) return 1;
    const gln = lgamma(a);
    if (x < a + 1) { // series for P, return 1-P
      let ap = a, sum = 1 / a, del = sum;
      for (let i = 0; i < 500; i++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-14) break; }
      return 1 - sum * Math.exp(-x + a * Math.log(x) - gln);
    }
    let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (let i = 1; i < 500; i++) {
      const an = -i * (i - a);
      b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; const del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-14) break;
    }
    return Math.exp(-x + a * Math.log(x) - gln) * h;
  }
  function lgamma(x) { // Lanczos
    const p = [0.9999999999998099, 676.5203681218851, -1259.1392167224028, 771.3234287776531, -176.6150291621406, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
    x -= 1;
    let a = p[0]; const t = x + 7.5;
    for (let i = 1; i < p.length; i++) a += p[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function bartlett(R, n) {
    const k = R.length, det = determinant(R);
    if (det <= 0 || n < 3 || k < 2) return null;
    const chi2 = -(n - 1 - (2 * k + 5) / 6) * Math.log(det);
    const df = k * (k - 1) / 2;
    return { chi2, df, p: gammaincc(df / 2, chi2 / 2) };
  }

  // ---------- main analysis ----------
  function analyze(headers, rows, columns, opts) {
    const o = Object.assign({ excludeFlagged: false, minSecondsPerItem: 1 }, opts || {});
    const items = columns.filter(c => c.selected && (c.kind === 'likert' || c.kind === 'option'));
    if (items.length < 2) return { error: '至少选择 2 道量表题才能算信度。' };
    const durationCol = columns.find(c => c.kind === 'duration');
    // scale bounds per item (for reverse scoring)
    items.forEach(col => {
      const scores = rows.map(r => cellScore(col, r[col.index])).filter(v => v !== null);
      col._lo = scores.length ? Math.min(...scores) : 1;
      col._hi = scores.length ? Math.max(...scores) : 5;
    });
    const respondents = rows.map((r, ri) => {
      const raw = items.map(col => cellScore(col, r[col.index]));
      const scored = raw.map((v, j) => (v === null ? null : (items[j].reverse ? items[j]._lo + items[j]._hi - v : v)));
      const present = scored.filter(v => v !== null);
      const flags = [];
      if (present.length < items.length) flags.push('有缺失');
      if (present.length >= 4 && present.every(v => v === present[0])) flags.push('全选同一项');
      else if (present.length >= 6 && sd(present) < 0.3) flags.push('答案几乎不变');
      let duration = null;
      if (durationCol) {
        duration = parseDuration(r[durationCol.index]);
        if (duration !== null && duration < items.length * o.minSecondsPerItem) flags.push('答得过快');
      }
      return { index: ri, raw, scored, flags, duration, complete: present.length === items.length };
    });
    const usable = respondents.filter(r => r.complete && (!o.excludeFlagged || r.flags.length === 0));
    if (usable.length < 3) return { error: '完整答卷少于 3 份，算不出可靠结果。先检查选题或取消「剔除可疑答卷」。' };
    const matrix = usable.map(r => r.scored);
    const alpha = cronbach(matrix);
    const R = correlationMatrix(matrix);
    const offDiag = [];
    for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) offDiag.push(R[i][j]);
    const meanR = offDiag.length ? mean(offDiag) : 0;
    const k = items.length;
    const stdAlpha = (k * meanR) / (1 + (k - 1) * meanR);
    const itemStats = items.map((col, j) => {
      const vals = matrix.map(r => r[j]);
      const rest = matrix.map(r => r.reduce((s, v, jj) => (jj === j ? s : s + v), 0));
      const without = matrix.map(r => r.filter((_, jj) => jj !== j));
      const dist = {};
      vals.forEach(v => { dist[v] = (dist[v] || 0) + 1; });
      return {
        header: col.header, dimension: col.dimension, reverse: col.reverse,
        mean: mean(vals), sd: sd(vals), min: Math.min(...vals), max: Math.max(...vals),
        itemTotalR: pearson(vals, rest),
        alphaIfDeleted: k > 2 ? cronbach(without) : null,
        dist,
      };
    });
    const dims = {};
    items.forEach((col, j) => { (dims[col.dimension] = dims[col.dimension] || []).push(j); });
    const dimensions = Object.entries(dims).map(([name, idx]) => ({
      name, count: idx.length,
      alpha: idx.length >= 2 ? cronbach(matrix.map(r => idx.map(j => r[j]))) : null,
      mean: mean(matrix.map(r => mean(idx.map(j => r[j])))),
    }));
    const kmo = kmoFromCorr(R);
    const bart = bartlett(R, usable.length);
    const flagged = respondents.filter(r => r.flags.length);
    return {
      items: items.map(c => c.header), respondents, usableCount: usable.length,
      totalCount: rows.length, flaggedCount: flagged.length,
      alpha, stdAlpha: isFinite(stdAlpha) ? stdAlpha : null, meanInterItemR: meanR,
      itemStats, dimensions, kmo: kmo ? kmo.kmo : null, kmoPerItem: kmo ? kmo.perItem : null,
      bartlett: bart, correlation: R,
    };
  }

  function parseDuration(v) {
    if (v == null || v === '') return null;
    const s = String(v).trim();
    if (isFinite(Number(s))) return Number(s);
    let sec = 0, matched = false;
    const h = s.match(/(\d+(?:\.\d+)?)\s*(?:小时|h)/i); if (h) { sec += Number(h[1]) * 3600; matched = true; }
    const m = s.match(/(\d+(?:\.\d+)?)\s*(?:分钟|分|min)/i); if (m) { sec += Number(m[1]) * 60; matched = true; }
    const ss = s.match(/(\d+(?:\.\d+)?)\s*(?:秒|s\b)/i); if (ss) { sec += Number(ss[1]); matched = true; }
    const colon = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
    if (colon) { sec = colon[3] ? Number(colon[1]) * 3600 + Number(colon[2]) * 60 + Number(colon[3]) : Number(colon[1]) * 60 + Number(colon[2]); matched = true; }
    return matched ? sec : null;
  }

  function verdictAlpha(a) {
    if (a === null || a === undefined) return { label: '算不出', tone: 'bad', text: '数据不足或总分没有波动。' };
    if (a >= 0.95) return { label: '很高（留意题目重复）', tone: 'warn', text: 'α≥0.95 有时说明题目问得太像，可以考虑删减。' };
    if (a >= 0.9) return { label: '优秀', tone: 'good', text: '内部一致性优秀。' };
    if (a >= 0.8) return { label: '良好', tone: 'good', text: '内部一致性良好，论文里可以放心报告。' };
    if (a >= 0.7) return { label: '可接受', tone: 'ok', text: '达到常用 0.70 门槛。' };
    if (a >= 0.6) return { label: '偏低', tone: 'warn', text: '低于 0.70，看下面「删题后 α」和题总相关找拖后腿的题。' };
    return { label: '低', tone: 'bad', text: '题目可能没在测同一件事，或有反向题没标记、先检查反向题。' };
  }
  function verdictKmo(k) {
    if (k === null || k === undefined) return { label: '算不出', tone: 'bad', text: '相关矩阵不可逆（题目完全共线或样本太少）。' };
    if (k >= 0.9) return { label: '极适合因子分析', tone: 'good', text: '' };
    if (k >= 0.8) return { label: '适合', tone: 'good', text: '' };
    if (k >= 0.7) return { label: '尚可', tone: 'ok', text: '' };
    if (k >= 0.6) return { label: '勉强', tone: 'warn', text: '' };
    return { label: '不适合', tone: 'bad', text: 'KMO<0.60 一般不建议做因子分析。' };
  }

  // ---------- exports ----------
  const fmt = (v, d = 3) => (v === null || v === undefined || !isFinite(v) ? '—' : Number(v).toFixed(d));
  function reportMarkdown(res, meta) {
    const m = meta || {};
    const lines = [];
    lines.push('# 问卷体检报告（SurveyLab 本地生成）');
    lines.push('');
    lines.push('- 数据：' + (m.source || '粘贴/导入的问卷导出表') + (m.fictional ? '（虚构示例数据）' : ''));
    lines.push('- 答卷总数 ' + res.totalCount + ' 份，纳入分析 ' + res.usableCount + ' 份，可疑答卷 ' + res.flaggedCount + ' 份' + (m.excludeFlagged ? '（已剔除可疑答卷后计算）' : '（未剔除，仅标记）'));
    lines.push('- 量表题 ' + res.items.length + ' 道');
    lines.push('');
    lines.push('## 信度');
    lines.push('');
    lines.push('Cronbach’s α = ' + fmt(res.alpha) + '（' + verdictAlpha(res.alpha).label + '），标准化 α = ' + fmt(res.stdAlpha) + '，题间平均相关 r = ' + fmt(res.meanInterItemR) + '。');
    if (res.dimensions.length > 1 || (res.dimensions[0] && res.dimensions[0].name !== '整体量表')) {
      lines.push('');
      lines.push('| 维度 | 题数 | α | 维度均分 |');
      lines.push('|---|---|---|---|');
      res.dimensions.forEach(d => lines.push('| ' + d.name + ' | ' + d.count + ' | ' + fmt(d.alpha) + ' | ' + fmt(d.mean, 2) + ' |'));
    }
    lines.push('');
    lines.push('## 效度（因子分析适用性）');
    lines.push('');
    lines.push('KMO = ' + fmt(res.kmo) + '（' + verdictKmo(res.kmo).label + '）' +
      (res.bartlett ? '；Bartlett 球形检验 χ²(' + res.bartlett.df + ') = ' + fmt(res.bartlett.chi2, 1) + '，p = ' + (res.bartlett.p < 0.001 ? '<0.001' : fmt(res.bartlett.p)) + '。' : '；Bartlett 检验算不出。'));
    lines.push('');
    lines.push('## 逐题诊断');
    lines.push('');
    lines.push('| 题目 | 维度 | 均值 | 标准差 | 校正题总相关 | 删题后 α |');
    lines.push('|---|---|---|---|---|---|');
    res.itemStats.forEach(s => lines.push('| ' + s.header.replace(/\|/g, '｜') + (s.reverse ? '（反向计分）' : '') + ' | ' + s.dimension + ' | ' + fmt(s.mean, 2) + ' | ' + fmt(s.sd, 2) + ' | ' + fmt(s.itemTotalR) + ' | ' + fmt(s.alphaIfDeleted) + ' |'));
    lines.push('');
    lines.push('## 可直接写进论文的一句话');
    lines.push('');
    lines.push('本量表共 ' + res.items.length + ' 个题项，' + res.usableCount + ' 份有效答卷的 Cronbach’s α 系数为 ' + fmt(res.alpha) +
      '，KMO 值为 ' + fmt(res.kmo) + (res.bartlett ? '，Bartlett 球形检验达到显著水平（χ²=' + fmt(res.bartlett.chi2, 1) + '，df=' + res.bartlett.df + '，p' + (res.bartlett.p < 0.001 ? '<0.001' : '=' + fmt(res.bartlett.p)) + '）' : '') + '。');
    lines.push('');
    lines.push('> 说明：α/KMO 为常用经验指标，不等于量表「有效」的全部证据；删题请结合题意，不要只看数字。数据全程在本地浏览器计算，未上传。');
    return lines.join('\n');
  }

  function cleanedCsv(headers, rows, columns, res) {
    const items = columns.filter(c => c.selected && (c.kind === 'likert' || c.kind === 'option'));
    const esc = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const head = ['答卷序号', ...items.map(c => c.header + '（计分）'), '量表均分', '可疑标记'];
    const lines = [head.map(esc).join(',')];
    res.respondents.forEach(r => {
      const present = r.scored.filter(v => v !== null);
      lines.push([r.index + 1, ...r.scored.map(v => (v === null ? '' : v)),
        present.length ? mean(present).toFixed(3) : '', r.flags.join('；')].map(esc).join(','));
    });
    return '\ufeff' + lines.join('\n');
  }

  // ---------- fictional demo data (seeded, labelled fictional in UI) ----------
  function mulberry32(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function demoTable() {
    const rand = mulberry32(20261229);
    const gauss = () => (rand() + rand() + rand() + rand() - 2) * 0.95;
    const headers = ['序号', '提交时间', '答题用时（秒）', '年级',
      '学习投入1.上课能跟上老师的节奏', '学习投入2.课后会主动复习', '学习投入3.遇到难题愿意花时间钻研', '学习投入4.经常拖到最后一刻才开始（反向）',
      '校园满意1.食堂口味合胃口', '校园满意2.宿舍环境舒适', '校园满意3.图书馆座位够用', '校园满意4.校园活动丰富'];
    const labels = ['非常不同意', '不同意', '一般', '同意', '非常同意'];
    const rows = [];
    for (let i = 0; i < 96; i++) {
      const traitA = gauss(), traitB = gauss() * 0.9 + traitA * 0.35;
      const item = (trait, loading) => {
        const v = Math.round(3 + trait * loading + gauss() * 0.85);
        return labels[Math.max(0, Math.min(4, v - 1))];
      };
      let answers = [
        item(traitA, 1.15), item(traitA, 1.05), item(traitA, 1.1),
        labels[4 - labels.indexOf(item(traitA, 1.0))], // reverse-worded raw answer
        item(traitB, 1.1), item(traitB, 1.0), item(traitB, 0.95), item(traitB, 1.05),
      ];
      let seconds = Math.round(55 + rand() * 140);
      if (i === 12 || i === 57) { answers = answers.map(() => '一般'); seconds = 9; } // straight-liners
      if (i === 33) { answers[2] = ''; }
      rows.push([String(i + 1), '2026-12-20 20:' + String(10 + (i % 49)).padStart(2, '0'), String(seconds),
        ['大一', '大二', '大三', '大四'][i % 4], ...answers]);
    }
    return { headers, rows, fictional: true };
  }

  const api = {
    parseTable, classifyColumns, guessDimension, cellScore, stripOptionPrefix, OPTION_SETS,
    mean, sd, variance, pearson, cronbach, correlationMatrix, invertMatrix, determinant,
    kmoFromCorr, bartlett, gammaincc, analyze, parseDuration,
    verdictAlpha, verdictKmo, reportMarkdown, cleanedCsv, demoTable, fmt,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SurveyCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
