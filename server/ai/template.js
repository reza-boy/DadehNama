/**
 * Built-in dashboard generator (no AI). Produces a standards-compliant starter dashboard
 * from the selected datasets so the studio works before an AI service is connected:
 * KPI tiles for single-row datasets, a chart for category/value datasets, a table otherwise.
 */
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const isNum = (t) => /int|num|dec|float|double|real|money/i.test(t || '');
const isDate = (name, t) => /date|time/i.test(t || '') || /(^|_)(date|day|month|year|time|tarikh)$/i.test(name);

/** Persian names for common column words; a column's own label (if the dataset defines one) wins. */
const WORDS = {
  revenue: 'درآمد', sales: 'فروش', amount: 'مبلغ', total: 'جمع', price: 'قیمت', cost: 'هزینه', profit: 'سود', margin: 'حاشیه سود',
  orders: 'تعداد سفارش', order: 'سفارش', customers: 'تعداد مشتریان', customer: 'مشتری', users: 'تعداد کاربران', count: 'تعداد', qty: 'تعداد', quantity: 'تعداد',
  avg: 'میانگین', average: 'میانگین', min: 'کمینه', max: 'بیشینه', sum: 'جمع', rate: 'نرخ', ratio: 'نسبت', share: 'سهم', growth: 'رشد', target: 'هدف',
  region: 'منطقه', city: 'شهر', province: 'استان', branch: 'شعبه', product: 'محصول', category: 'دسته', channel: 'کانال فروش', department: 'واحد', employee: 'کارمند',
  month: 'ماه', year: 'سال', day: 'روز', date: 'تاریخ', week: 'هفته', quarter: 'فصل', balance: 'مانده', debit: 'بدهکار', credit: 'بستانکار', account: 'حساب',
  per: 'به ازای', value: 'مقدار', name: 'نام', status: 'وضعیت', id: 'شناسه',
};
const PHRASES = { avg_order: 'میانگین مبلغ سفارش', avg_order_value: 'میانگین مبلغ سفارش', order_count: 'تعداد سفارش', customer_count: 'تعداد مشتریان', total_sales: 'جمع فروش', total_revenue: 'جمع درآمد' };
export function faLabel(col) {
  const name = typeof col === 'string' ? col : col?.name;
  if (col && typeof col === 'object' && col.label) return col.label;
  const key = String(name || '').toLowerCase();
  if (PHRASES[key]) return PHRASES[key];
  if (/[\u0600-\u06FF]/.test(key)) return name;
  const parts = key.split(/[_\s-]+/).filter(Boolean);
  if (!parts.length || !parts.every((w) => WORDS[w])) return name;
  // "avg_price" → «میانگین قیمت»; single words map directly
  return parts.map((w) => WORDS[w]).join(' ');
}

/** Decide how a dataset is shown, from its columns and (if known) row count. */
export function planSlot(ds) {
  const cols = ds.columns || [];
  const nums = cols.filter((c) => isNum(c.type)).map((c) => c.name);
  const dims = cols.filter((c) => !isNum(c.type)).map((c) => c.name);
  if (ds.rowCount === 1 && nums.length) return { kind: 'kpi', nums: nums.slice(0, 4) };
  if (dims.length && nums.length) return { kind: isDate(dims[0], cols.find((c) => c.name === dims[0])?.type) ? 'line' : 'bar', dim: dims[0], value: nums[0] };
  return { kind: 'table', cols: cols.slice(0, 8).map((c) => c.name) };
}

export function templateDashboard({ title, datasets }) {
  const manifest = {
    name: title,
    description: 'ساخته‌شده در استودیو داشبورد',
    version: '1.0.0',
    refreshInterval: 300,
    filters: [],
    datasets: datasets.map((ds) => ({
      key: ds.key, label: ds.name, columns: (ds.columns || []).map((c) => c.name), params: [],
      sample: (ds.sample || []).slice(0, 5),
    })),
  };
  const slots = datasets.map((ds) => ({ ds, plan: { ...planSlot(ds), labels: Object.fromEntries((ds.columns || []).map((c) => [c.name, faLabel(c)])) } }));
  const cards = slots.map(({ ds, plan }) => `
    <section class="card${plan.kind === 'kpi' ? ' kpis' : plan.kind === 'table' ? ' wide' : ''}">
      <h2>${esc(ds.name)}</h2>
      <div id="slot-${ds.key}" class="${plan.kind === 'kpi' ? 'kpi-row' : plan.kind === 'table' ? 'table-wrap' : 'chart'}"><div class="loading">در حال بارگذاری…</div></div>
    </section>`).join('');
  const plans = JSON.stringify(Object.fromEntries(slots.map(({ ds, plan }) => [ds.key, plan])));
  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)}</title>
  <link rel="stylesheet" href="/vendor/fonts/vazirmatn.css" />
  <script src="/vendor/echarts.min.js"></script>
  <script src="/vendor/prism-sdk.js"></script>
  <script type="application/prism-manifest">
${JSON.stringify(manifest, null, 2)}
  </script>
  <style>
    :root { --bg: #fafaf9; --card: #fff; --fg: #1c1917; --muted: #78716c; --border: #e7e5e4; }
    [data-theme="dark"] { --bg: #0c0c0d; --card: #161618; --fg: #f5f5f4; --muted: #a8a29e; --border: #ffffff14; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 20px; font-family: Vazirmatn, sans-serif; background: var(--bg); color: var(--fg); }
    .grid { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr)); }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 16px; padding: 18px; min-width: 0; }
    .card.kpis, .card.wide { grid-column: 1 / -1; }
    h2 { margin: 0 0 12px; font-size: 15px; font-weight: 600; }
    .chart { height: 300px; direction: ltr; }
    .kpi-row { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); }
    .kpi { border: 1px solid var(--border); border-radius: 12px; padding: 16px 14px; text-align: center; display: flex; flex-direction: column; align-items: center; justify-content: center; }
    .kpi .label { color: var(--muted); font-size: 13px; }
    .kpi .value { font-variant-numeric: tabular-nums; white-space: nowrap; font-size: 26px; font-weight: 700; margin-top: 6px; color: var(--prism-accent, var(--fg)); }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { padding: 8px 10px; border-bottom: 1px solid var(--border); text-align: right; white-space: nowrap; }
    th { color: var(--muted); font-weight: 500; }
    .loading, .error { color: var(--muted); font-size: 13px; padding: 12px 0; }
    .error { color: #dc2626; }
  </style>
</head>
<body>
  <main class="grid">${cards}
  </main>
  <script>
    var PLANS = ${plans};
    var F = Prism.format;
    var charts = [];
    function css(name, fallback) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback; }
    function fmt(v) { return typeof v === 'number' ? F.number(v) : (v == null ? '—' : String(v)); }
    // large figures read as «۳۴۱٫۸ میلیون» rather than a long string of digits
    function big(v) { return typeof v === 'number' && Math.abs(v) >= 1e6 ? F.compact(v) : fmt(v); }
    function lbl(plan, c) { return (plan.labels && plan.labels[c]) || c; }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function render(key, plan, rows) {
      var el = document.getElementById('slot-' + key);
      // loads can overlap (ready, theme, filters): never reuse a chart whose DOM was replaced
      var old = window.echarts && echarts.getInstanceByDom(el);
      if (old) { old.dispose(); charts = charts.filter(function (c) { return c !== old; }); }
      if (!rows.length) { el.innerHTML = '<div class="loading">داده‌ای برای نمایش نیست</div>'; return; }
      if (plan.kind === 'kpi') {
        el.innerHTML = plan.nums.map(function (n) { return '<div class="kpi"><div class="label">' + esc(lbl(plan, n)) + '</div><div class="value" title="' + esc(fmt(rows[0][n])) + '">' + big(rows[0][n]) + '</div></div>'; }).join('');
      } else if (plan.kind === 'table') {
        var cols = plan.cols.length ? plan.cols : Object.keys(rows[0]);
        el.innerHTML = '<table><thead><tr>' + cols.map(function (c) { return '<th>' + esc(lbl(plan, c)) + '</th>'; }).join('') + '</tr></thead><tbody>' +
          rows.slice(0, 50).map(function (r) { return '<tr>' + cols.map(function (c) { return '<td>' + esc(big(r[c])) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>';
      } else {
        el.innerHTML = '';
        var chart = echarts.init(el);
        charts.push(chart);
        chart.setOption({
          textStyle: { fontFamily: 'Vazirmatn' },
          color: [css('--prism-accent', '#F5A524')],
          grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
          tooltip: { trigger: 'axis', valueFormatter: function (v) { return big(v); } },
          xAxis: { type: 'category', data: rows.map(function (r) { return plan.kind === 'line' ? F.date(r[plan.dim]) : r[plan.dim]; }), axisLabel: { color: css('--muted', '#888') } },
          yAxis: { type: 'value', axisLabel: { color: css('--muted', '#888'), formatter: function (v) { return F.compact(v); } }, splitLine: { lineStyle: { color: css('--border', '#eee') } } },
          series: [{ name: lbl(plan, plan.value), type: plan.kind, data: rows.map(function (r) { return r[plan.value]; }), smooth: true, barMaxWidth: 36, areaStyle: plan.kind === 'line' ? { opacity: 0.12 } : undefined }],
        });
      }
    }
    function load() {
      Object.keys(PLANS).forEach(function (key) {
        Prism.data(key).then(function (rows) { render(key, PLANS[key], rows); })
          .catch(function (e) { document.getElementById('slot-' + key).innerHTML = '<div class="error">خطا: ' + esc(e.message) + '</div>'; });
      });
    }
    Prism.ready().then(function () { return document.fonts.ready; }).then(load);
    Prism.onFilterChange(load);
    Prism.onRefresh(load);
    Prism.onThemeChange(load);
    window.addEventListener('resize', function () { charts.forEach(function (c) { c.resize(); }); });
  </script>
</body>
</html>
`;
}
