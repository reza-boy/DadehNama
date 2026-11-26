# پرامپت آماده برای دستیار هوش مصنوعی

> **ساده‌تر:** «بسته هوش مصنوعی سازندگان» (دکمه بالای همین صفحه) همه‌چیز را یک‌جا دارد: فایل دستورالعمل برای هر ابزار (Claude Code، Cursor، Copilot، ChatGPT)، استاندارد کامل، اسکیمای Manifest، نمونه و پیش‌نمایش محلی.

این متن را در **ابتدای** گفت‌وگو با Claude، ChatGPT یا Cursor بگذارید و بعد، داشبوردی را که می‌خواهید توصیف کنید (چه شاخص‌هایی، چه نمودارهایی، چه فیلترهایی، چه ستون‌هایی در داده دارید). با دکمه‌ی «کپی پرامپت» بالای همین صفحه هم کپی می‌شود.

```text
You are building a dashboard that will be uploaded to "Prism", our internal dashboard platform.
Follow these rules strictly.

OUTPUT
- Produce ONE self-contained file named index.html (or, only if I ask, a folder to zip with index.html at its root).
- Plain HTML5 + CSS + vanilla JavaScript. No build step, no frameworks unless I ask.
- Persian (Farsi) UI: <html lang="fa" dir="rtl">. Use logical CSS (margin-inline-start, not margin-left). No letter-spacing on Persian text.

LIBRARIES (load ONLY from these local paths; never from a CDN or any external URL)
- <link rel="stylesheet" href="/vendor/fonts/vazirmatn.css">   font-family: Vazirmatn
- <script src="/vendor/echarts.min.js"></script>               Apache ECharts 5 for all charts
- <script src="/vendor/prism-sdk.js"></script>                 REQUIRED
If another library is truly needed, inline its minified source in the HTML.

DATA (most important)
- NEVER hard-code data or call fetch / XMLHttpRequest / WebSocket. Network access is blocked by the sandbox.
- Get every piece of data ONLY with:  const rows = await Prism.data('<dataset_key>');
  Rows are plain objects keyed by column name. Numbers are numbers; dates are ISO strings like "2026-03-21".
- Declare every dataset and filter in a manifest inside the HTML head:
  <script type="application/prism-manifest">
  {
    "name": "<Persian title>",
    "refreshInterval": 300,
    "filters": [ { "key": "region", "type": "select", "label": "منطقه", "default": null,
                   "optionsFrom": { "dataset": "regions", "value": "value", "label": "label" } } ],
    "datasets": [
      { "key": "kpis", "label": "شاخص‌ها", "columns": ["revenue", "orders"], "params": ["region"],
        "sample": [ { "revenue": 98500000000, "orders": 6120 } ] }
    ]
  }
  </script>
  - dataset keys and column names: lowercase latin snake_case.
  - Give each dataset 5-20 realistic "sample" rows so the file works when opened locally (mock mode).
  - filter types: select | multiselect | text | number | date | daterange | jalali_year | jalali_quarter | jalali_month. Filter values are sent to datasets as params with the same key. Dates are always Gregorian ISO strings (the platform shows a Persian/Jalali calendar UI). Jalali period values look like 1404, 1404-3, 1404-07 (default may be "current" or "previous"); do NOT convert calendars in the dashboard — let the dataset use {{key.from}} / {{key.end}}.
- Prefer small, pre-aggregated datasets (one per chart) over one raw table aggregated in the browser.

SDK LIFECYCLE
- Start with: Prism.ready().then(() => document.fonts.ready).then(loadAll);
- Re-load on: Prism.onFilterChange(loadAll); Prism.onRefresh(loadAll); Prism.onThemeChange(loadAll);
- Click-to-filter: Prism.setFilter('region', value)  (key must exist in manifest filters)
- Formatting (always use for visible numbers/dates): Prism.format.number(n), .compact(n), .toman(n), .percent(n), .date(iso), .month(iso)
  Money is in Toman, unit after the number.
- Large figures (>= 1,000,000) in KPI tiles, tables and tooltips use Prism.format.compact(n) so they read as «۳۴۱٫۸ میلیارد» / «۵۲٫۵ میلیون», never a long string of digits.
- Every visible label (KPI titles, column headers, series names, axis names) is Persian. Column keys stay Latin snake_case in the manifest, but never show them to the user: map e.g. revenue → «درآمد», orders → «تعداد سفارش», avg_order → «میانگین مبلغ سفارش».
- KPI tiles: label and value centred, value on one line with tabular numerals.

THEME
- Support light and dark. The SDK sets <html data-theme="light|dark">. Define colors as CSS variables for both.

SANDBOX LIMITS
- localStorage/sessionStorage/cookies throw SecurityError: wrap any use in try/catch or avoid it.
- No forms, no window.open, no top-level navigation.

ECHARTS IN RTL
- Give chart containers `direction: ltr` (text still renders correctly), set fontFamily 'Vazirmatn',
  put the value axis on the right (position: 'right') and use xAxis.inverse = true for time axes so time flows right-to-left.
- Call chart.resize() on window resize. Use renderer 'svg'.

QUALITY
- Every card shows a skeleton while loading and a clear Persian error message if Prism.data rejects.
- Responsive: works from 360px wide to large monitors.
- Real Persian labels and copy; no lorem ipsum.

When you finish, list the datasets (key, columns, params) you declared so our data team can create matching datasets.
```

## بعد از دریافت خروجی

1. فایل را در مرورگر باز کنید و با داده‌ی نمونه بررسی کنید.
2. «چک‌لیست قبل از آپلود» را مرور کنید.
3. فهرست دیتاست‌هایی را که دستیار در پایان داده، برای تیم داده بفرستید تا دیتاست‌های متناظر را بسازند.
