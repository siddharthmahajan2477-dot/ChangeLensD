import { pdfReport } from './report-download.js';
import { reportPresentation } from './report-presentation.js';

export function drawChart(ctx, days, top, style, maximum, heading) {
  const left = 95;
  const width = 900;
  const height = 250;
  const bottom = top + height;
  const interval = width / days.length;
  const x = index => left + interval * (index + 0.5);
  const y = count => bottom - height * count / maximum;

  ctx.font = 'bold 26px sans-serif';
  ctx.fillStyle = '#172b4d';
  ctx.fillText(heading ?? (style === 'bar' ? 'Number of changes · Bar chart' : 'Daily trend · Line chart'), left, top - 26);
  ctx.font = '18px sans-serif';
  ctx.textAlign = 'right';
  for (let tick = 0; tick <= maximum; tick += Math.max(1, maximum / 4)) {
    const row = y(tick);
    ctx.fillStyle = '#44546f';
    ctx.fillText(String(tick), left - 12, row + 6);
    ctx.strokeStyle = '#dcdfe4';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left, row);
    ctx.lineTo(left + width, row);
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  const labelStep = Math.ceil(days.length / 7);
  days.forEach(({ date }, index) => {
    if ((index % labelStep === 0 && days.length - 1 - index >= labelStep / 2) || index === days.length - 1) {
      ctx.fillStyle = '#44546f';
      ctx.fillText(date.slice(5), x(index), bottom + 32);
    }
  });
  ctx.textAlign = 'left';

  ctx.fillStyle = '#0c66e4';
  ctx.strokeStyle = '#0c66e4';
  ctx.lineWidth = 3;
  let previous = null;
  days.forEach(({ count }, index) => {
    if (count === null) {
      previous = null;
      ctx.fillStyle = '#626f86';
      ctx.fillRect(x(index) - interval * 0.25, bottom - 4, interval * 0.5, 4);
      ctx.fillStyle = '#0c66e4';
      return;
    }
    const row = y(count);
    if (style === 'bar') {
      ctx.fillRect(x(index) - interval * 0.29, row, interval * 0.58, bottom - row);
      return;
    }
    if (previous !== null) {
      ctx.beginPath();
      ctx.moveTo(...previous);
      ctx.lineTo(x(index), row);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x(index), row, Math.min(4, interval * 0.4), 0, 2 * Math.PI);
    ctx.fill();
    previous = [x(index), row];
  });
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#172b4d';
  const countLabelStep = Math.ceil(days.length / 30);
  days.forEach(({ count }, index) => {
    if (count !== null && index % countLabelStep === 0) ctx.fillText(String(count), x(index), y(count) - 9);
  });
  ctx.textAlign = 'left';
}

async function createActivityPdf(activity, timeZone, projectKey, selectedRange) {
  const days = activity.days.map(day => ({
    date: day.date,
    count: day.count ?? (day.observedCount > 0 ? day.observedCount : null)
  }));
  if (!days.length) throw new Error('Daily counts unavailable.');
  const maximum = Math.max(4, Math.ceil(Math.max(...days.map(day => day.count ?? 0)) / 4) * 4);
  const chartPages = [];
  const method = activity.complete
    ? 'Counts unique Jira issues created per day in the current project.'
    : 'Partial results. Positive counts are minimums. Gray marks mean unavailable.';
  const scope = [projectKey, days[0].date + ' to ' + days.at(-1).date, timeZone].filter(Boolean).join(' · ');
  const blob = await pdfReport([
    'Changes per day', scope,
    'Evidence checked at ' + new Date().toISOString(),
    selectedRange === 'since' ? 'Since the first visible ChangeLens form ticket' : 'Jira issues created per day', method
  ], (canvas, text) => {
    const page = document.createElement('canvas');
    page.width = canvas.width;
    page.height = canvas.height;
    page.getContext('2d').drawImage(canvas,0,0);
    page.setAttribute('role','img');
    const series = chartPages.length ? [] : days.map(day => day.date + ' · ' + (day.count ?? 'Unavailable'));
    page.setAttribute('aria-label',[...text,...series].join('\n'));
    chartPages.push(page);
  }, reportPresentation('workspace', {
    drawPage(canvas,index) {
      if(index!==0)return;
      const ctx=canvas.getContext('2d');
      drawChart(ctx,days,340,'bar',maximum);
      drawChart(ctx,days,820,'line',maximum);
    }
  }));
  return { pages:chartPages, blob };
}

export function mountDailyChanges(anchor, invoke, getContext) {
  const section = document.createElement('section');
  section.className = 'cl-change-summary';
  section.setAttribute('aria-label', 'Changes per day');
  const controls = document.createElement('div');
  controls.className = 'cl-change-summary-controls';
  const title = document.createElement('strong');
  title.textContent = 'Changes per day';
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  const preview = document.createElement('div');
  preview.className = 'cl-change-summary-preview';
  preview.setAttribute('role', 'region');
  preview.setAttribute('aria-label', 'Changes per day PDF preview');
  preview.tabIndex = 0;
  const pdfView = document.createElement('div');
  pdfView.hidden = true;
  const rangeLabel = document.createElement('label');
  rangeLabel.textContent = 'Date range ';
  const range = document.createElement('select');
  for (const [value, label] of [['week', 'Week'], ['month', 'One month'], ['year', 'Yearly'], ['since', 'Since first ChangeLens ticket']]) {
    range.add(new Option(label, value));
  }
  range.value = 'month';
  range.addEventListener('change', () => void refresh());
  rangeLabel.append(range);
  pdfView.append(rangeLabel, preview);
  let snapshot;
  let loading;

  function refresh() {
    if (loading) return loading;
    status.textContent = 'Loading daily changes…';
    refreshButton.disabled = true;
    range.disabled = true;
    loading = (async () => {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const selectedRange = range.value;
      const [activity, context] = await Promise.all([invoke('getProjectActivity', { timeZone, range: selectedRange }), getContext()]);
      const projectKey = context.extension?.project?.key;
      if (activity.status === 'no-start') {
        snapshot = undefined;
        preview.replaceChildren();
        status.textContent = 'No visible Jira issue created through the ChangeLens form. Choose another date range.';
        return;
      }
      snapshot = { ...await createActivityPdf(activity, timeZone, projectKey, selectedRange), range: selectedRange };
      preview.replaceChildren(...snapshot.pages);
      status.textContent = activity.complete ? '' : 'Partial Jira activity. See the PDF for details.';
    })().catch(() => {
      snapshot = undefined;
      preview.replaceChildren();
      status.textContent = 'Could not load daily changes. Try refreshing.';
    }).finally(() => {
      refreshButton.disabled = false;
      range.disabled = false;
      loading = undefined;
    });
    return loading;
  }

  function button(label, action) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'workspace-secondary';
    item.textContent = label;
    item.addEventListener('click', action);
    return item;
  }
  const view = button('View PDF', () => {
    pdfView.hidden = !pdfView.hidden;
    view.textContent = pdfView.hidden ? 'View PDF' : 'Hide PDF';
    view.setAttribute('aria-expanded', String(!pdfView.hidden));
    if (!pdfView.hidden) void refresh();
  });
  view.setAttribute('aria-expanded', 'false');
  const refreshButton = button('Refresh charts', refresh);
  const download = button('Download PDF', async () => {
    download.disabled = true;
    try {
      await refresh();
      if (!snapshot) return;
      const url = URL.createObjectURL(snapshot.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'changes-per-day-' + snapshot.range + '.pdf';
      section.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } finally {
      download.disabled = false;
    }
  });
  controls.append(title, view, refreshButton, download);
  section.append(controls, status, pdfView);
  anchor.after(section);
  return section;
}
