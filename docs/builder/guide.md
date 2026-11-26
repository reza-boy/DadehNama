# استاندارد ساخت داشبورد برای داده‌نما

این سند قواعدی است که هر داشبوردی که برای داده‌نما ساخته می‌شود باید رعایت کند؛ چه دستی نوشته شود و چه با دستیار هوش مصنوعی (Claude، ChatGPT، Cursor و …).

## خلاصه در یک نگاه

| موضوع | استاندارد |
|---|---|
| خروجی نهایی | یک فایل `index.html` یا یک بسته `zip` که `index.html` در ریشه‌ی آن است |
| زبان برنامه‌نویسی | HTML5 + CSS + JavaScript. هر فریم‌ورکی (React، Vue، Svelte، …) مجاز است به شرطی که **خروجی build آن فایل‌های استاتیک** باشد |
| کتابخانه نمودار | پیشنهادی: Apache ECharts از مسیر `/vendor/echarts.min.js`. هر کتابخانه‌ی دیگری (d3، Chart.js، three.js) مجاز است اگر داخل بسته باشد |
| داده | **فقط** از طریق `Prism.data()`. هیچ داده‌ای داخل فایل نوشته نشود (جز `sample` در Manifest) |
| شبکه | `fetch`، `XMLHttpRequest`، `WebSocket` و CDN همگی **مسدود** هستند |
| قرارداد داده | Manifest (لیست دیتاست‌ها و فیلترها) داخل HTML یا فایل `prism.manifest.json` |
| جهت و زبان | `<html lang="fa" dir="rtl">`، فونت وزیرمتن، اعداد فارسی |
| حجم | حداکثر ۲۵ مگابایت برای بسته |

## چرخه کار

1. **ساخت:** با پرامپت آماده (بخش «پرامپت آماده برای AI») داشبورد را بسازید.
2. **تست محلی:** «بسته هوش مصنوعی سازندگان» را از صفحه راهنما دانلود کنید و `node preview.mjs <پوشه-داشبورد>` را اجرا کنید (فقط Node.js لازم است). SDK خودکار به **حالت Mock** می‌رود و داده‌ی `sample` داخل Manifest را نمایش می‌دهد. باز کردن مستقیم فایل با دوبار کلیک کار نمی‌کند، چون مسیرهای `/vendor/...` فقط از طریق یک سرور در دسترس‌اند.
3. **آپلود:** در داده‌نما ← داشبوردها ← «آپلود داشبورد». سامانه بسته را بررسی و هشدارها را نمایش می‌دهد.
4. **اتصال داده:** در تب «اتصال داده»، هر اسلات Manifest را به یک دیتاست واقعی وصل کنید. ستون‌ها خودکار مقایسه می‌شوند.
5. **انتشار و اشتراک:** داشبورد را منتشر کنید و به کاربران یا نقش‌ها دسترسی بدهید.
6. **به‌روزرسانی:** نسخه‌ی جدید را در تب «نسخه‌ها» آپلود کنید. نسخه‌های قبلی نگه داشته می‌شوند و بازگشت به آن‌ها یک کلیک است.

## ساختار بسته

```
my-dashboard.zip
├── index.html            ← الزامی، در ریشه
├── prism.manifest.json   ← اختیاری (اگر Manifest داخل HTML نیست)
├── thumbnail.png         ← اختیاری، تصویر کارت داشبورد (۱۶:۹)
├── assets/               ← css، js، تصاویر، فونت‌ها
└── …
```

پسوندهای مجاز: `html, css, js, mjs, json, map, png, jpg, gif, svg, webp, avif, ico, woff, woff2, ttf, otf, csv, txt, md, mp4, webm`.

> اگر از React/Vue/Vite استفاده می‌کنید، `base` را نسبی بگذارید (`base: './'`) و پوشه‌ی `dist` را zip کنید.

## محیط اجرا و محدودیت‌های امنیتی

داشبورد داخل یک **iframe ایزوله (sandbox)** با سیاست امنیتی سخت‌گیرانه اجرا می‌شود. این یعنی:

- **مجاز:** اسکریپت‌های داخل صفحه و داخل بسته، `eval`، تصاویر و فونت‌های داخل بسته یا `data:`، WebGL و canvas، `alert`/`print`، دانلود فایل (مثلاً خروجی CSV).
- **مسدود:** هر درخواست شبکه (`fetch`، XHR، WebSocket)، بارگذاری از CDN یا هر دامنه‌ی بیرونی، فرم‌ها، دسترسی به کوکی، `localStorage`/`sessionStorage`/`indexedDB` (خطای `SecurityError` می‌دهند)، باز کردن پنجره‌ی جدید و تغییر آدرس صفحه‌ی اصلی.

نتیجه: داشبورد هرگز توکن کاربر را نمی‌بیند و نمی‌تواند داده‌ای خارج از دیتاست‌های متصل‌شده بخواند. تنها راه ارتباط، `Prism SDK` است.

### کتابخانه‌های آماده روی پلتفرم

| مسیر | محتوا |
|---|---|
| `/vendor/prism-sdk.js` | SDK داده‌نما (الزامی) |
| `/vendor/echarts.min.js` | Apache ECharts 5 |
| `/vendor/fonts/vazirmatn.css` | فونت وزیرمتن (وزن‌های ۳۰۰ تا ۷۰۰) |

هر کتابخانه‌ی دیگری لازم دارید، فایلش را داخل بسته بگذارید یا داخل HTML جاسازی کنید.

## قواعد طراحی (فارسی و راست‌چین)

- `<html lang="fa" dir="rtl">` و فونت `Vazirmatn`. هرگز `letter-spacing` روی متن فارسی نگذارید.
- اعداد نمایشی فارسی باشند: `Prism.format.number()`، `toman()`، `percent()`، `compact()`.
- تاریخ‌ها شمسی نمایش داده شوند: `Prism.format.date()` و `Prism.format.month()`. داده در دیتاست به صورت ISO میلادی (`2026-03-21`) می‌آید. برای فیلتر ماه/فصل/سال شمسی از فیلترهای `jalali_month`، `jalali_quarter` و `jalali_year` استفاده کنید (جزئیات در manifest.md)؛ تبدیل تقویم را در داشبورد انجام ندهید.
- مبلغ‌ها به **تومان** و واحد بعد از عدد.
- از CSS منطقی استفاده کنید (`margin-inline-start` به جای `margin-left`).
- تم روشن و تیره: SDK روی `<html>` ویژگی `data-theme="light|dark"` می‌گذارد؛ رنگ‌ها را با متغیرهای CSS برای هر دو تعریف کنید.
- **ECharts در صفحه‌ی راست‌چین:** ظرف نمودار را `direction: ltr` کنید تا برچسب‌های فارسی درست اندازه‌گیری شوند، محور زمان را `inverse: true` بگذارید تا از راست به چپ پیش برود، و قبل از رسم منتظر `document.fonts.ready` بمانید.
- برای هر بلوک، حالت بارگذاری (skeleton) و پیام خطای فارسی داشته باشید.

## الگوی پایه

```html
<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8">
  <link rel="stylesheet" href="/vendor/fonts/vazirmatn.css">
  <script src="/vendor/echarts.min.js"></script>
  <script src="/vendor/prism-sdk.js"></script>
  <script type="application/prism-manifest">
  {
    "name": "فروش منطقه‌ای",
    "filters": [ { "key": "region", "type": "select", "label": "منطقه",
                   "optionsFrom": { "dataset": "regions", "value": "value", "label": "label" } } ],
    "datasets": [
      { "key": "by_region", "label": "فروش مناطق", "columns": ["region", "revenue"], "params": ["region"],
        "sample": [ { "region": "تهران", "revenue": 3100000000 } ] },
      { "key": "regions", "columns": ["value", "label"], "sample": [ { "value": "تهران", "label": "تهران" } ] }
    ]
  }
  </script>
</head>
<body>
  <div id="chart" style="height:320px; direction:ltr"></div>
  <script>
    const chart = echarts.init(document.getElementById('chart'));
    async function load() {
      const rows = await Prism.data('by_region');           // فیلترها خودکار اعمال می‌شوند
      chart.setOption({
        xAxis: { type: 'category', data: rows.map(r => r.region), inverse: true },
        yAxis: { type: 'value', position: 'right', axisLabel: { formatter: Prism.format.compact } },
        series: [{ type: 'bar', data: rows.map(r => r.revenue) }]
      });
    }
    Prism.ready().then(() => document.fonts.ready).then(load);
    Prism.onFilterChange(load);
    Prism.onRefresh(load);
  </script>
</body>
</html>
```

## داشبوردهای ساخته‌شده با «runtime» دستیار هوش مصنوعی

بعضی دستیارها داشبورد را با یک لایه‌ی داده‌ی داخلی (مثلاً `window.dash` با `dash.data('assets')` و داده‌ی CSV جاسازی‌شده در `window.__CSV`) می‌سازند. این ساختار خوب است و فقط لایه‌ی داده باید عوض شود:

1. داده‌ی جاسازی‌شده (`window.__CSV` و مانند آن) را حذف کنید و برای هر جدول یک دیتاست در Manifest تعریف کنید (چند سطر نمونه در `sample`).
2. در لایه‌ی داده، به جای خواندن CSV، داده را از پلتفرم بگیرید:

```js
// قبل: Object.keys(window.__CSV).forEach(id => SRC[id] = d3.csvParse(window.__CSV[id]));
// بعد:
const keys = ['assets', 'ops', 'counts'];
Prism.ready()
  .then(() => Promise.all(keys.map(k => Prism.data(k).then(rows => { SRC[k] = rows; }))))
  .then(() => dash._start());
```

3. هر `fetch` باقی‌مانده را حذف کنید و `localStorage` را داخل `try/catch` نگه دارید.
4. **کارایی:** اگر داشبورد کل جدول خام را می‌گیرد و در مرورگر تجمیع می‌کند، برای داده‌ی واقعی (ده‌ها هزار سطر) بهتر است تجمیع را در دیتاست (SQL) یا پایپ‌لاین ETL انجام دهید. سقف هر دیتاست ۵۰٬۰۰۰ سطر است.

## نسخه‌گذاری

- در Manifest فیلد `version` (مثلاً `1.2.0`) را با هر تغییر به‌روز کنید؛ پلتفرم هم شماره‌ی نسخه‌ی خودش را نگه می‌دارد.
- اگر نسخه‌ی جدید اسلات داده‌ی تازه‌ای اضافه کند که هنوز متصل نیست، داشبورد خودکار به حالت پیش‌نویس برمی‌گردد تا کاربران صفحه‌ی خراب نبینند.
- کلید (`key`) دیتاست‌ها را بی‌دلیل عوض نکنید؛ اتصال‌ها با همین کلید نگه داشته می‌شوند.
