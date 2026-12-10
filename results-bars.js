/* Horizontal score bars with provider icons, 95% CI whiskers, and filter/condition support. */
(() => {
  const chart = document.getElementById('performance-chart');
  if (!chart) return;
  const boards = window.MUTABENCH_LEADERBOARDS || window.EVAGENT_LEADERBOARDS || {};
  const rowsElement = document.getElementById('performance-rows');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let current = '', visible = false, played = false, animations = [];
  let activeFilter = 'all', activeCondition = 'best', searchQuery = '';

  const ICON_MAP = {
    google: 'assets/model-icons/googlegemini.svg',
    deepseek: 'assets/model-icons/deepseek.svg',
    qwen: 'assets/model-icons/qwen.svg',
    openai: 'assets/model-icons/openai.svg',
    biofm: 'assets/model-icons/biofm.svg',
  };

  function getFilteredRows(board) {
    const base = (activeCondition === 'sequence' && Array.isArray(board.sequenceRows) && board.sequenceRows.length)
      ? board.sequenceRows
      : board.rows;
    return base
      .filter(row => Number.isFinite(row.score))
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

  function settle() {
    animations.forEach(animation => animation.cancel());
    animations = [];
  }

  function reveal() {
    settle();
    if (!visible || reduced.matches || document.hidden) return;
    played = true;
    animations = [...chart.querySelectorAll('.performance-bar')].map((bar, i) =>
      bar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
        duration: 600, delay: i * 40, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards'
      })
    );
  }

  function render(view, animate = true) {
    if (!boards[view]) return;
    settle();
    current = view;
    const board = boards[view];
    const format = row => `${board.percent ? `${row.score.toFixed(1)}%` : row.score.toFixed(3)}`;
    const rows = getFilteredRows(board);

    const step = board.percent ? 10 : .1;
    const min = Math.min(0, Math.floor(Math.min(...rows.map(row => row.ciLow ?? row.score), 0) / step) * step);
    const max = board.percent ? 100 : Math.max(step, Math.ceil(Math.max(...rows.map(row => row.ciHigh ?? row.score), 0) / step) * step);
    const percentage = value => (value - min) / (max - min) * 100;
    const zero = percentage(0);
    const metric = `${board.group === 'external' ? '' : 'Mean '}${board.metric}`;

    chart.dataset.view = view;
    chart.dataset.rowCount = rows.length;
    chart.dataset.wideModels = String(!!board.expandedModelList);
    chart.style.setProperty('--zero-position', `${zero}%`);
    chart.style.setProperty('--baseline-color', '#F5B5BF');
    document.getElementById('performance-metric').textContent = metric;

    const scaleFormat = value => board.percent ? `${value.toFixed(0)}%` : value.toFixed(1);
    document.getElementById('performance-scale-min').textContent = scaleFormat(min);
    document.getElementById('performance-scale-max').textContent = scaleFormat(max);

    const condNote = (activeCondition === 'sequence' && board.sequenceRows?.length)
      ? `${board.cohort} Showing fixed sequence/SMILES-only LLM comparison.`
      : (board.cohort || '');
    document.getElementById('performance-coverage').textContent = condNote;
    document.getElementById('performance-baseline-label').textContent = board.expandedModelList ? 'RF baselines' : 'Specialist & task-specific baselines';
    document.getElementById('performance-baseline-legend').hidden = !rows.some(row => row.kind === 'baseline');
    chart.setAttribute('aria-label', `${board.label}, ${board.variantLabel || board.group}, ${metric}.`);

    if (!rows.length) {
      const empty = document.createElement('li');
      empty.className = 'performance-row';
      empty.textContent = 'No models match the active filter.';
      rowsElement.replaceChildren(empty);
      return;
    }

    rowsElement.replaceChildren(...rows.map((row, i) => {
      const position = (activeFilter === 'all' && !searchQuery && activeCondition === 'best' && row.rank) ? row.rank : i + 1;
      const tied = board.expandedModelList && rows.filter(r => r.rank === position).length > 1;
      const item = document.createElement('li');
      item.className = 'performance-row';
      item.dataset.model = row.modelKey || row.model;
      item.dataset.score = row.score;
      item.dataset.kind = row.kind;

      const rank = document.createElement('span');
      rank.className = 'performance-rank';
      rank.textContent = `${tied ? '=' : ''}${position}`;
      rank.setAttribute('aria-hidden', 'true');

      const modelWrap = document.createElement('div');
      modelWrap.className = 'performance-model-wrap';
      const iconSrc = ICON_MAP[row.provider || 'biofm'];
      if (iconSrc) {
        const icon = document.createElement('img');
        icon.className = 'model-provider-icon';
        icon.src = iconSrc;
        icon.alt = '';
        icon.width = 18;
        icon.height = 18;
        modelWrap.append(icon);
      }

      const model = document.createElement('a');
      model.className = 'performance-model';
      model.href = '#model-table';
      model.textContent = row.model;
      const ciTip = (Number.isFinite(row.ciLow) && Number.isFinite(row.ciHigh))
        ? ` | 95% CI [${row.ciLow.toFixed(3)}, ${row.ciHigh.toFixed(3)}]`
        : '';
      model.title = `${row.type} | Input: ${row.input}${row.thinking ? ` | Thinking: ${row.thinking}` : ''}${ciTip}`;
      model.setAttribute('aria-label', `${tied ? 'Tied ' : ''}${position}. ${row.model}, ${row.type}, ${metric} ${format(row)}, ${row.input}.`);
      model.addEventListener('click', () => {
        document.dispatchEvent(new CustomEvent('mutabench:request-table-view'));
      });
      modelWrap.append(model);
      if (row.openWeights) {
        const badge = document.createElement('span');
        badge.className = 'open-badge';
        badge.textContent = 'Open';
        badge.title = 'Open weights / reproducible model';
        modelWrap.append(badge);
      }

      const plot = document.createElement('div');
      plot.className = 'performance-plot';
      const track = document.createElement('div');
      track.className = 'performance-track';
      const bar = document.createElement('span');
      bar.className = 'performance-bar';
      bar.setAttribute('aria-hidden', 'true');

      const value = percentage(row.score);
      bar.style.left = `${Math.min(zero, value)}%`;
      bar.style.width = `${Math.abs(value - zero)}%`;
      bar.style.transformOrigin = row.score < 0 ? 'right center' : 'left center';
      track.append(bar);

      if (Number.isFinite(row.ciLow) && Number.isFinite(row.ciHigh)) {
        const leftPct = Math.max(0, percentage(row.ciLow));
        const rightPct = Math.min(100, percentage(row.ciHigh));
        if (rightPct > leftPct) {
          const whisker = document.createElement('span');
          whisker.className = 'ci-whisker';
          whisker.setAttribute('aria-hidden', 'true');
          whisker.style.left = `${leftPct}%`;
          whisker.style.width = `${rightPct - leftPct}%`;
          track.append(whisker);
        }
      }

      const score = document.createElement('span');
      score.className = 'performance-score';
      score.textContent = format(row);
      score.style.left = `${Math.max(zero, value, Number.isFinite(row.ciHigh) ? percentage(row.ciHigh) : 0)}%`;
      track.append(score);
      plot.append(track);
      item.append(rank, modelWrap, plot);
      return item;
    }));
    if (animate) reveal();
  }

  document.addEventListener('mutabench:board-change', event => {
    activeFilter = event.detail.filter || 'all';
    activeCondition = event.detail.condition || 'best';
    searchQuery = (event.detail.search || '').toLowerCase();
    render(event.detail.view, event.detail.view !== current);
  });
  chart.addEventListener('focusin', settle);
  reduced.addEventListener('change', settle);
  document.addEventListener('visibilitychange', () => { if (document.hidden) settle(); });
  new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
    if (!visible) settle();
    else if (!played) reveal();
  }, { threshold: .15 }).observe(chart);
  render(chart.dataset.view || 'protein', false);
})();
