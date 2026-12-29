(function () {
  'use strict';
  const C = window.SurveyCore;
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let state = { headers: [], rows: [], columns: [], result: null, fictional: false, source: '' };

  // theme: light default, remember choice, respect system on first visit
  const savedTheme = localStorage.getItem('surveylab-theme');
  const applyTheme = t => {
    document.documentElement.dataset.theme = t;
    $('themeBtn').textContent = t === 'dark' ? '浅色' : '深色';
  };
  applyTheme(savedTheme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  $('themeBtn').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('surveylab-theme', next);
    applyTheme(next);
  });

  let toastTimer;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  const KIND_LABEL = { likert: '数字量表题', option: '文本选项题', duration: '答题用时', meta: '元信息', number: '数字列', text: '文本列' };

  function loadTable(headers, rows, fictional, source) {
    state = { headers, rows, columns: C.classifyColumns(headers, rows), result: null, fictional, source };
    // auto-mark reverse items whose header says so
    state.columns.forEach(c => { if (/反向|反计分|reverse/i.test(c.header)) c.reverse = true; });
    $('dataMeta').textContent = '已载入 ' + rows.length + ' 份答卷、' + headers.length + ' 列' +
      (fictional ? '（虚构示例数据，仅演示）' : '') + '。自动识别量表题 ' +
      state.columns.filter(c => c.selected).length + ' 道，可在下方调整。';
    renderColumns();
    runAnalysis();
    $('columnsPanel').hidden = false;
    $('resultPanel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function renderColumns() {
    $('columnList').innerHTML = state.columns.map((c, i) => {
      const selectable = c.kind === 'likert' || c.kind === 'option';
      return '<div class="col-row' + (c.selected ? '' : ' off') + '" data-i="' + i + '">' +
        '<label class="check"><input type="checkbox" class="col-check" data-i="' + i + '"' +
        (c.selected ? ' checked' : '') + (selectable ? '' : ' disabled') + ' aria-label="纳入量表"></label>' +
        '<span class="col-name">' + esc(c.header) + '</span>' +
        '<span class="kind">' + KIND_LABEL[c.kind] + (c.missing ? ' · 缺失' + c.missing : '') + '</span>' +
        (selectable
          ? '<input class="dim-input" data-i="' + i + '" value="' + esc(c.dimension) + '" aria-label="维度名" title="维度名，同名分组">' +
            '<button type="button" class="btn toggle rev-btn" data-i="' + i + '" aria-pressed="' + c.reverse + '">反向计分</button>'
          : '') +
        '</div>';
    }).join('');
    $('columnList').querySelectorAll('.col-check').forEach(el => el.addEventListener('change', () => {
      state.columns[Number(el.dataset.i)].selected = el.checked;
      renderColumns(); runAnalysis();
    }));
    $('columnList').querySelectorAll('.rev-btn').forEach(el => el.addEventListener('click', () => {
      const c = state.columns[Number(el.dataset.i)];
      c.reverse = !c.reverse;
      el.setAttribute('aria-pressed', c.reverse);
      runAnalysis();
    }));
    $('columnList').querySelectorAll('.dim-input').forEach(el => el.addEventListener('change', () => {
      state.columns[Number(el.dataset.i)].dimension = el.value.trim() || '整体量表';
      runAnalysis();
    }));
  }

  function runAnalysis() {
    if (!state.rows.length) return;
    const res = C.analyze(state.headers, state.rows, state.columns, {
      excludeFlagged: $('excludeFlagged').checked,
      minSecondsPerItem: Math.max(0, Number($('minSec').value) || 0),
    });
    state.result = res;
    $('resultPanel').hidden = false;
    if (res.error) {
      $('verdict').innerHTML = '<b class="tone-warn">还算不出来</b>　' + esc(res.error);
      $('stats').innerHTML = ''; $('dims').innerHTML = '';
      $('itemTable').innerHTML = ''; $('flaggedList').innerHTML = '';
      return;
    }
    const va = C.verdictAlpha(res.alpha), vk = C.verdictKmo(res.kmo);
    $('verdict').innerHTML = '整体 Cronbach’s α = <b class="tone-' + va.tone + '">' + C.fmt(res.alpha) + '（' + va.label + '）</b>' +
      (va.text ? '，' + esc(va.text) : '') +
      ' KMO = <b class="tone-' + vk.tone + '">' + C.fmt(res.kmo) + '（' + vk.label + '）</b>' +
      (res.bartlett ? '，Bartlett p ' + (res.bartlett.p < 0.001 ? '&lt;0.001' : '= ' + C.fmt(res.bartlett.p)) + '。' : '。') +
      (state.fictional ? ' <span class="tag">虚构示例</span>' : '');
    const stats = [
      [res.usableCount + ' / ' + res.totalCount, '纳入分析 / 答卷总数'],
      [C.fmt(res.alpha), 'Cronbach’s α · ' + va.label],
      [C.fmt(res.stdAlpha), '标准化 α'],
      [C.fmt(res.kmo), 'KMO · ' + vk.label],
      [res.bartlett ? C.fmt(res.bartlett.chi2, 1) : '—', 'Bartlett χ²（df=' + (res.bartlett ? res.bartlett.df : '—') + '）'],
      [res.flaggedCount + ' 份', '可疑答卷（乱填/缺失/过快）'],
    ];
    $('stats').innerHTML = stats.map(s => '<div class="stat"><div class="v">' + s[0] + '</div><div class="k">' + s[1] + '</div></div>').join('');

    if (res.dimensions.length > 1 || res.dimensions[0].name !== '整体量表') {
      $('dims').innerHTML = '<h3>分维度信度</h3><div class="dim-bars">' + res.dimensions.map(d =>
        '<div class="dim-bar"><span>' + esc(d.name) + '（' + d.count + '题）</span>' +
        '<span class="bar"><i style="width:' + Math.max(0, Math.min(100, (d.alpha || 0) * 100)) + '%"></i></span>' +
        '<span>α=' + C.fmt(d.alpha) + ' · 均分 ' + C.fmt(d.mean, 2) + '</span></div>').join('') + '</div>';
    } else $('dims').innerHTML = '';

    const maxDist = Math.max(1, ...res.itemStats.flatMap(s => Object.values(s.dist)));
    $('itemTable').innerHTML =
      '<thead><tr><th>题目</th><th>分布</th><th>均值</th><th>标准差</th><th>题总相关</th><th>删题后 α</th><th>提示</th></tr></thead><tbody>' +
      res.itemStats.map(s => {
        const keys = Object.keys(s.dist).map(Number).sort((a, b) => a - b);
        const dist = '<span class="dist" title="' + keys.map(k => k + '分×' + s.dist[k]).join('，') + '">' +
          keys.map(k => '<i style="height:' + Math.max(8, s.dist[k] / maxDist * 100) + '%"></i>').join('') + '</span>';
        const tips = [];
        if (s.itemTotalR !== null && s.itemTotalR < 0) tips.push('负相关，检查是否反向题');
        else if (s.itemTotalR !== null && s.itemTotalR < 0.3) tips.push('题总相关偏低');
        if (s.alphaIfDeleted !== null && res.alpha !== null && s.alphaIfDeleted > res.alpha + 0.02) tips.push('删此题 α 明显上升');
        if (s.sd < 0.3) tips.push('答案几乎没波动');
        return '<tr><td>' + esc(s.header) + (s.reverse ? ' <span class="kind">反向</span>' : '') + '</td><td>' + dist + '</td>' +
          '<td>' + C.fmt(s.mean, 2) + '</td><td>' + C.fmt(s.sd, 2) + '</td>' +
          '<td class="' + (s.itemTotalR !== null && s.itemTotalR < 0.3 ? 'tone-warn' : '') + '">' + C.fmt(s.itemTotalR) + '</td>' +
          '<td>' + C.fmt(s.alphaIfDeleted) + '</td><td>' + esc(tips.join('；') || '—') + '</td></tr>';
      }).join('') + '</tbody>';

    const flagged = res.respondents.filter(r => r.flags.length);
    $('flaggedList').innerHTML = flagged.length
      ? flagged.slice(0, 60).map(r => '<div class="f">第 ' + (r.index + 1) + ' 份答卷' +
          r.flags.map(f => '<span class="tag">' + esc(f) + '</span>').join('') +
          (r.duration !== null ? ' <span class="meta">用时 ' + Math.round(r.duration) + ' 秒</span>' : '') + '</div>').join('') +
        (flagged.length > 60 ? '<p class="meta">…其余 ' + (flagged.length - 60) + ' 份见清洗后 CSV 的标记列。</p>' : '')
      : '<div class="f">没有发现全选同一项、缺失或答得过快的答卷。</div>';
  }

  $('analyzeBtn').addEventListener('click', () => {
    const text = $('pasteBox').value;
    if (!text.trim()) { toast('先粘贴表格，或点「试用示例」'); return; }
    const t = C.parseTable(text);
    if (t.rows.length < 3) { toast('数据太少：至少需要 3 份答卷'); return; }
    loadTable(t.headers, t.rows, false, '粘贴的问卷导出表');
  });
  $('demoBtn').addEventListener('click', () => {
    const d = C.demoTable();
    $('pasteBox').value = [d.headers.join(','), ...d.rows.map(r => r.join(','))].join('\n');
    loadTable(d.headers, d.rows, true, '虚构示例');
    toast('已载入虚构示例：含 2 份全选同一项、1 份缺失、1 道反向题');
  });
  $('fileInput').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    file.text().then(text => {
      $('pasteBox').value = text.slice(0, 200000);
      const t = C.parseTable(text);
      if (t.rows.length < 3) { toast('文件里答卷太少'); return; }
      loadTable(t.headers, t.rows, false, '文件 ' + file.name);
    }).catch(() => toast('文件读取失败，换 CSV 试试'));
    e.target.value = '';
  });
  document.addEventListener('dragover', e => e.preventDefault());
  document.addEventListener('drop', e => {
    e.preventDefault();
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) file.text().then(text => {
      const t = C.parseTable(text);
      if (t.rows.length >= 3) loadTable(t.headers, t.rows, false, '文件 ' + file.name);
      else toast('拖入的文件答卷太少');
    });
  });
  $('clearBtn').addEventListener('click', () => {
    $('pasteBox').value = ''; $('dataMeta').textContent = '';
    $('columnsPanel').hidden = true; $('resultPanel').hidden = true;
    state = { headers: [], rows: [], columns: [], result: null, fictional: false, source: '' };
  });
  $('excludeFlagged').addEventListener('change', runAnalysis);
  $('minSec').addEventListener('change', runAnalysis);

  function report() {
    if (!state.result || state.result.error) return null;
    return C.reportMarkdown(state.result, {
      source: state.source, fictional: state.fictional, excludeFlagged: $('excludeFlagged').checked,
    });
  }
  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  $('copyReportBtn').addEventListener('click', async () => {
    const md = report();
    if (!md) { toast('先完成一次体检'); return; }
    try { await navigator.clipboard.writeText(md); toast('中文报告已复制，可粘到论文/文档'); }
    catch { download('问卷体检报告.md', md, 'text/markdown'); toast('剪贴板不可用，已改为下载报告'); }
  });
  $('dlReportBtn').addEventListener('click', () => {
    const md = report();
    if (md) download('问卷体检报告.md', md, 'text/markdown'); else toast('先完成一次体检');
  });
  $('dlCsvBtn').addEventListener('click', () => {
    if (!state.result || state.result.error) { toast('先完成一次体检'); return; }
    download('清洗后问卷数据.csv', C.cleanedCsv(state.headers, state.rows, state.columns, state.result), 'text/csv');
    toast('已下载：计分列 + 均分 + 可疑标记');
  });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
