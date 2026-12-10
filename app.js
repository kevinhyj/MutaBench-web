/* Leaderboard controller (Matrix / Bars / Table), filters, URL deep-linking, quickstart tabs & copy. */
const leaderboardData = window.MUTABENCH_LEADERBOARDS || window.EVAGENT_LEADERBOARDS || {};
const overviewData = window.MUTABENCH_OVERVIEW || { tracks: [], rows: [] };

const body = document.getElementById('leaderboard-body');
const groups = [...document.querySelectorAll('[data-result-group]')];
const taskChoices = document.getElementById('performance-tasks');
const variantChoice = document.getElementById('performance-variant');
const filterButtons = [...document.querySelectorAll('[data-model-filter]')];
const viewButtons = [...document.querySelectorAll('[data-board-view]')];
const conditionSelect = document.getElementById('board-condition-select');
const searchInput = document.getElementById('board-search-input');
const exportCsvBtn = document.getElementById('board-export-csv');
const matrixPanel = document.getElementById('matrix-panel');
const chartTableShell = document.getElementById('chart-table-shell');
const perfChartEl = document.getElementById('performance-chart');
const tablePanel = document.getElementById('model-table-panel');
const matrixHead = document.getElementById('matrix-head');
const matrixBody = document.getElementById('matrix-body');

let selectedBoard = 'protein';
let activeView = 'bars';
let activeFilter = 'all';
let activeCondition = 'best';
let searchQuery = '';
let matrixSortKey = 'macroMean';
let matrixSortAsc = false;
const rememberedBoards = {};

const ICON_MAP = {
  google: 'assets/model-icons/googlegemini.svg',
  deepseek: 'assets/model-icons/deepseek.svg',
  qwen: 'assets/model-icons/qwen.svg',
  openai: 'assets/model-icons/openai.svg',
  biofm: 'assets/model-icons/biofm.svg',
};

function syncUrlParams() {
  const params = new URLSearchParams(location.search);
  params.set('view', activeView);
  params.set('task', selectedBoard);
  params.set('filter', activeFilter);
  params.set('cond', activeCondition);
  const next = `${location.pathname}?${params.toString()}${location.hash}`;
  history.replaceState(null, '', next);
}

function getActiveRows(board) {
  const base = (activeCondition === 'sequence' && Array.isArray(board.sequenceRows) && board.sequenceRows.length)
    ? board.sequenceRows
    : board.rows;
  return base
    .filter(row => {
      if (activeFilter === 'llm') return row.kind === 'llm';
      if (activeFilter === 'baseline') return row.kind === 'baseline';
      if (activeFilter === 'open') return !!row.openWeights;
      return true;
    })
    .filter(row => !searchQuery || row.model.toLowerCase().includes(searchQuery))
    .slice()
    .sort((a, b) => b.score - a.score);
}

function renderOverviewMatrix() {
  if (!matrixHead || !matrixBody || !overviewData.tracks.length) return;
  const tracks = overviewData.tracks;
  const maxByTrack = {};
  tracks.forEach(t => {
    const vals = overviewData.rows.map(r => r.scores[t.key]).filter(v => typeof v === 'number');
    maxByTrack[t.key] = vals.length ? Math.max(...vals) : null;
  });

  const headRow = document.createElement('tr');
  const SHORT_TRACK_LABELS = {
    'protein': 'Protein',
    'rna': 'RNA',
    'protein-protein': 'PPI',
    'protein-rna': 'P–RNA',
    'protein-dna': 'P–DNA',
    'protein-ligand': 'P–Lig',
    'ligand': 'ADMET Cls',
    'ligand-regression': 'ADMET Reg',
  };
  const cols = [
    { key: 'model', label: 'Model' },
    { key: 'coverage', label: 'Tracks' },
    { key: 'macroMean', label: 'Macro' },
    ...tracks.map(t => ({ key: t.key, label: `${SHORT_TRACK_LABELS[t.key] || t.label} (${t.n || '—'})`, jump: t.key })),
  ];
  cols.forEach(col => {
    const th = document.createElement('th');
    th.scope = 'col';
    const arrow = matrixSortKey === col.key ? (matrixSortAsc ? ' ↑' : ' ↓') : '';
    th.textContent = col.label + arrow;
    th.title = col.jump ? `Click to sort by ${col.label} (double-click to open bar chart)` : `Sort by ${col.label}`;
    th.addEventListener('click', () => {
      if (matrixSortKey === col.key) matrixSortAsc = !matrixSortAsc;
      else { matrixSortKey = col.key; matrixSortAsc = (col.key === 'model'); }
      renderOverviewMatrix();
    });
    if (col.jump) {
      th.addEventListener('dblclick', () => {
        setBoardView('bars');
        renderBoard(col.jump);
      });
    }
    headRow.append(th);
  });
  matrixHead.replaceChildren(headRow);

  const filtered = overviewData.rows.filter(row => {
    if (activeFilter === 'llm') return row.kind === 'llm';
    if (activeFilter === 'baseline') return row.kind === 'baseline';
    if (activeFilter === 'open') return !!row.openWeights;
    return true;
  }).filter(row => !searchQuery || row.model.toLowerCase().includes(searchQuery));

  filtered.sort((a, b) => {
    let va, vb;
    if (matrixSortKey === 'model') {
      va = a.model.toLowerCase(); vb = b.model.toLowerCase();
      return matrixSortAsc ? va.localeCompare(vb) : vb.localeCompare(va);
    }
    if (matrixSortKey === 'coverage' || matrixSortKey === 'macroMean') {
      va = a[matrixSortKey] ?? -999; vb = b[matrixSortKey] ?? -999;
    } else {
      va = a.scores[matrixSortKey] ?? -999; vb = b.scores[matrixSortKey] ?? -999;
    }
    return matrixSortAsc ? va - vb : vb - va;
  });

  matrixBody.replaceChildren(...filtered.map(row => {
    const tr = document.createElement('tr');
    const tdModel = document.createElement('td');
    tdModel.className = 'model-cell';
    const wrap = document.createElement('div');
    wrap.className = 'performance-model-wrap';
    const icon = document.createElement('img');
    icon.className = 'model-provider-icon';
    icon.src = ICON_MAP[row.provider || 'biofm'];
    icon.alt = '';
    icon.width = 16;
    icon.height = 16;
    wrap.append(icon);
    const nameSpan = document.createElement('span');
    nameSpan.textContent = row.model;
    wrap.append(nameSpan);
    if (row.openWeights) {
      const b = document.createElement('span');
      b.className = 'open-badge';
      b.textContent = 'Open';
      wrap.append(b);
    }
    tdModel.append(wrap);
    tr.append(tdModel);

    const tdCov = document.createElement('td');
    tdCov.className = 'matrix-score-cell';
    tdCov.textContent = `${row.coverage}/8`;
    tr.append(tdCov);

    const tdMacro = document.createElement('td');
    tdMacro.className = 'matrix-score-cell';
    tdMacro.textContent = typeof row.macroMean === 'number' ? row.macroMean.toFixed(3) : '—';
    tr.append(tdMacro);

    tracks.forEach(t => {
      const td = document.createElement('td');
      td.className = 'matrix-score-cell';
      const val = row.scores[t.key];
      if (typeof val === 'number') {
        const span = document.createElement('span');
        span.textContent = val.toFixed(3);
        if (maxByTrack[t.key] !== null && Math.abs(val - maxByTrack[t.key]) < 1e-6) {
          span.className = 'matrix-score-top';
        }
        td.title = `${row.model} on ${t.label} (${row.arms[t.key] || ''})`;
        td.append(span);
      } else {
        td.textContent = '—';
        td.style.color = '#94a3b8';
      }
      tr.append(td);
    });
    return tr;
  }));
}

function setBoardView(view) {
  activeView = view;
  viewButtons.forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.boardView === view)));
  if (matrixPanel) matrixPanel.hidden = (view !== 'matrix');
  if (chartTableShell) chartTableShell.hidden = (view === 'matrix');
  if (perfChartEl) perfChartEl.hidden = (view !== 'bars');
  if (tablePanel) tablePanel.hidden = (view !== 'table');
  if (view === 'matrix') renderOverviewMatrix();
  syncUrlParams();
}

function renderBoard(view = 'protein') {
  if (!body || !leaderboardData[view]) return;
  const board = leaderboardData[view];
  selectedBoard = view;
  rememberedBoards[board.group] = view;
  if (perfChartEl) perfChartEl.dataset.view = view;

  const hasSeq = Array.isArray(board.sequenceRows) && board.sequenceRows.length > 0;
  if (conditionSelect) {
    conditionSelect.disabled = !hasSeq;
    if (!hasSeq && activeCondition === 'sequence') {
      activeCondition = 'best';
      conditionSelect.value = 'best';
    }
  }

  const rows = getActiveRows(board);
  body.replaceChildren(...rows.map((row, idx) => {
    const tr = document.createElement('tr');
    tr.dataset.kind = row.kind;
    const rankNum = (activeFilter === 'all' && !searchQuery && activeCondition === 'best' && row.rank) ? row.rank : idx + 1;
    const ciStr = (Number.isFinite(row.ciLow) && Number.isFinite(row.ciHigh))
      ? ` [${row.ciLow.toFixed(3)}, ${row.ciHigh.toFixed(3)}]`
      : '';
    const cells = [
      ['rank', `${board.expandedModelList && rows.filter(r => r.rank === rankNum).length > 1 ? '=' : ''}${rankNum}`],
      ['model-cell', row.model],
      ['model-type', row.type],
      ['score', (board.percent ? `${row.score.toFixed(1)}%` : row.score.toFixed(3)) + ciStr],
      ['input-arm', row.input]
    ];
    cells.forEach(([className, value]) => {
      const td = document.createElement('td');
      td.className = className;
      td.textContent = value;
      tr.append(td);
    });
    return tr;
  }));

  document.getElementById('leaderboard-summary').textContent = board.summary;
  document.getElementById('leaderboard-score-heading').textContent = `${board.metric} (95% CI)`;
  document.querySelector('#model-table caption').textContent = `${board.label}: ${board.variantLabel || board.group}. Models ranked by ${board.metric}.`;
  document.getElementById('leaderboard-input-heading').textContent = (board.group === 'zero' && activeCondition === 'best') ? 'Input (Best Performance)' : 'Input';

  groups.forEach(button => {
    const selected = button.dataset.resultGroup === board.group;
    button.setAttribute('aria-pressed', String(selected));
    button.tabIndex = selected ? 0 : -1;
  });

  const siblings = Object.entries(leaderboardData).filter(([, item]) => item.group === board.group);
  if (taskChoices.dataset.group !== board.group) {
    taskChoices.dataset.group = board.group;
    const tasks = [...new Set(siblings.map(([, item]) => item.task))];
    taskChoices.replaceChildren(...tasks.map(task => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'selection-control';
      button.dataset.task = task;
      button.textContent = siblings.find(([, item]) => item.task === task)[1].label;
      button.setAttribute('aria-controls', 'performance-chart model-table');
      button.addEventListener('click', () => {
        const current = leaderboardData[selectedBoard];
        const options = siblings.filter(([, item]) => item.task === task);
        renderBoard((options.find(([, item]) => item.variant === current.variant) || options[0])[0]);
      });
      return button;
    }));
  }
  [...taskChoices.children].forEach(button => {
    const selected = button.dataset.task === board.task;
    button.setAttribute('aria-pressed', String(selected));
    button.tabIndex = selected ? 0 : -1;
  });

  const variants = siblings.filter(([, item]) => item.task === board.task);
  document.getElementById('performance-condition').hidden = variants.length < 2;
  document.querySelector('label[for="performance-variant"]').textContent = board.group === 'multi' ? 'Evaluation round' : 'Comparison & support';
  variantChoice.replaceChildren(...variants.map(([key, item]) => new Option(item.variantLabel || item.label, key, false, key === view)));

  document.dispatchEvent(new CustomEvent('mutabench:board-change', {
    detail: { view, filter: activeFilter, condition: activeCondition, search: searchQuery }
  }));
  syncUrlParams();
}

viewButtons.forEach(btn => btn.addEventListener('click', () => setBoardView(btn.dataset.boardView)));
filterButtons.forEach(btn => btn.addEventListener('click', () => {
  activeFilter = btn.dataset.modelFilter;
  filterButtons.forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
  if (activeView === 'matrix') renderOverviewMatrix();
  renderBoard(selectedBoard);
}));
conditionSelect?.addEventListener('change', () => {
  activeCondition = conditionSelect.value;
  renderBoard(selectedBoard);
});
searchInput?.addEventListener('input', () => {
  searchQuery = searchInput.value.trim().toLowerCase();
  if (activeView === 'matrix') renderOverviewMatrix();
  renderBoard(selectedBoard);
});
exportCsvBtn?.addEventListener('click', () => {
  const board = leaderboardData[selectedBoard];
  if (!board) return;
  const rows = getActiveRows(board);
  const lines = [['rank', 'model', 'type', 'score', 'ci_low', 'ci_high', 'input', 'assays'].join(',')];
  rows.forEach((r, idx) => {
    const csvEscape = v => `"${String(v ?? '').replaceAll('"', '""')}"`;
    lines.push([r.rank || idx + 1, csvEscape(r.model), csvEscape(r.type), r.score.toFixed(6), r.ciLow ?? '', r.ciHigh ?? '', csvEscape(r.input), r.assays ?? ''].join(','));
  });
  const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `mutabench_${selectedBoard}_${activeCondition}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
});

document.addEventListener('mutabench:request-table-view', () => setBoardView('table'));
document.addEventListener('mutabench:select-board', event => renderBoard(event.detail.view));

groups.forEach(button => button.addEventListener('click', () => {
  const group = button.dataset.resultGroup;
  if (activeView === 'matrix') setBoardView('bars');
  renderBoard(rememberedBoards[group] || Object.keys(leaderboardData).find(key => leaderboardData[key].group === group));
}));
variantChoice?.addEventListener('change', () => renderBoard(variantChoice.value));

// Initialize from URL query parameters if present
(() => {
  const params = new URLSearchParams(location.search);
  const task = params.get('task');
  const view = params.get('view');
  const filter = params.get('filter');
  const cond = params.get('cond');
  if (filter && ['all', 'llm', 'baseline', 'open'].includes(filter)) {
    activeFilter = filter;
    filterButtons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.modelFilter === filter)));
  }
  if (cond && ['best', 'sequence'].includes(cond) && conditionSelect) {
    activeCondition = cond;
    conditionSelect.value = cond;
  }
  renderBoard((task && leaderboardData[task]) ? task : 'protein');
  setBoardView((view && ['matrix', 'bars', 'table'].includes(view)) ? view : 'bars');
})();

// Hero terminal tabs + Quickstart code tabs + one-click Copy buttons
const TERMINAL_SNIPPETS = {
  cli: `pip install "mutabench[data,llm]"\nmutabench run --tasks examples/tasks.json --labels examples/labels.csv --adapter openai --model gpt-5 --output runs/gpt5`,
  harbor: `mutabench export-harbor --tasks examples/tasks.json --labels examples/labels.csv --reward-mode clipped01 --output harbor_out\nharbor run --registry-path harbor_out/registry.json --dataset mutabench-core@1.0 --agent oracle`,
  docker: `docker build -t ghcr.io/kevinhyj/mutabench:1.0.0 .\ndocker run --rm -v "$PWD:/work" -w /work ghcr.io/kevinhyj/mutabench:1.0.0 evaluate --tasks examples/tasks.json --labels examples/labels.csv --predictions examples/predictions.csv --output outputs/eval.json`
};
const heroTermPre = document.getElementById('hero-terminal-code');
const heroTermCopy = document.getElementById('hero-terminal-copy');
document.querySelectorAll('[data-terminal-tab]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-terminal-tab]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
    if (heroTermPre) heroTermPre.textContent = TERMINAL_SNIPPETS[btn.dataset.terminalTab] || TERMINAL_SNIPPETS.cli;
  });
});

function wireCopyButton(button, getTargetText) {
  if (!button) return;
  button.addEventListener('click', async () => {
    const text = getTargetText();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    const orig = button.textContent;
    button.dataset.copied = 'true';
    button.textContent = 'Copied';
    setTimeout(() => {
      button.dataset.copied = 'false';
      button.textContent = orig;
    }, 1500);
  });
}
wireCopyButton(heroTermCopy, () => heroTermPre?.textContent || '');
document.querySelectorAll('[data-copy-target]').forEach(btn => {
  wireCopyButton(btn, () => document.getElementById(btn.dataset.copyTarget)?.textContent || '');
});

// Section navigation highlighting & back-to-top observer
const sectionLinks = [...document.querySelectorAll('.section-navigation a, .home-section-links a')];
const sections = [...document.querySelectorAll('.section-navigation a')]
  .map(link => document.getElementById(link.hash.slice(1))).filter(Boolean);
let pending = false, destination = null, settleTimer;

function selectSection(id) {
  sectionLinks.forEach(link => {
    if (link.hash === `#${id}`) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
}
function updateSection() {
  pending = false;
  if (destination) return;
  const boundary = (document.querySelector('.section-navigation')?.offsetHeight || 80) + 48;
  let active = sections[0];
  sections.forEach(section => { if (section.getBoundingClientRect().top <= boundary) active = section; });
  selectSection(active?.id);
}
function finishNavigation() { clearTimeout(settleTimer); destination = null; updateSection(); }
function selectDestination(hash) {
  const target = sections.find(section => `#${section.id}` === hash);
  if (!target) return;
  destination = target.id;
  selectSection(destination);
  clearTimeout(settleTimer);
  settleTimer = setTimeout(finishNavigation, 200);
}
document.querySelectorAll('a[href^="#"]').forEach(link => {
  link.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    selectDestination(link.hash);
  });
});
window.addEventListener('scroll', () => {
  if (destination) { clearTimeout(settleTimer); settleTimer = setTimeout(finishNavigation, 160); }
  if (!pending) { pending = true; requestAnimationFrame(updateSection); }
}, { passive: true });
window.addEventListener('wheel', finishNavigation, { passive: true });
window.addEventListener('touchstart', finishNavigation, { passive: true });
window.addEventListener('hashchange', () => {
  if (sections.some(section => `#${section.id}` === location.hash)) selectDestination(location.hash);
  else finishNavigation();
});
window.addEventListener('resize', updateSection);
updateSection();
if (location.hash) selectDestination(location.hash);

const backToTop = document.querySelector('.back-to-top');
const homeHero = document.querySelector('.home-hero');
if (backToTop && homeHero) {
  const inset = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  new IntersectionObserver(entries => {
    if (backToTop.hasAttribute('data-export-static')) return;
    backToTop.hidden = entries[0].boundingClientRect.bottom > inset;
  }, { threshold: 0, rootMargin: `-${inset}px 0px 0px 0px` }).observe(homeHero);
}
