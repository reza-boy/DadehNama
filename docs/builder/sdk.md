# مرجع Prism SDK

```html
<script src="/vendor/prism-sdk.js"></script>
```

SDK یک شیء سراسری `Prism` می‌سازد. داخل پلتفرم از طریق `postMessage` با صفحه‌ی میزبان حرف می‌زند؛ خارج از پلتفرم (باز کردن مستقیم فایل) به **حالت Mock** می‌رود.

## راه‌اندازی

### `Prism.ready(): Promise<Context>`
وقتی پلتفرم اطلاعات اولیه را فرستاد resolve می‌شود. همه‌ی کارها را بعد از آن شروع کنید.

```js
const ctx = await Prism.ready();
// ctx = { user, theme, locale, filters, manifest, dashboard, mock? }
```

| فیلد | توضیح |
|---|---|
| `user` | `{ fullName, username, department }` کاربر بیننده |
| `theme` | `'light'` یا `'dark'` |
| `filters` | مقدار فعلی فیلترهای داشبورد |
| `manifest` | Manifest تأییدشده |
| `dashboard` | `{ id, title, version }` |

### `Prism.isMock: boolean`
در حالت Mock (خارج از پلتفرم) `true` است.

## داده

### `Prism.data(key, params?): Promise<Row[]>`
سطرهای دیتاست متصل به اسلات `key` را برمی‌گرداند. **فیلترهای فعلی داشبورد خودکار به‌عنوان پارامتر ارسال می‌شوند**؛ `params` آن‌ها را بازنویسی می‌کند.

```js
const rows = await Prism.data('by_region');                 // با فیلترهای فعلی
const y2025 = await Prism.data('monthly', { year: '2025' }); // بازنویسی یک پارامتر
```

- فقط پارامترهایی که دیتاست تعریف کرده به سرور می‌رسند؛ بقیه نادیده گرفته می‌شوند.
- `null` یا رشته‌ی خالی یعنی «همه».
- امنیت سطح سطر (RLS) سمت سرور اعمال می‌شود؛ هر کاربر فقط سطرهای مجاز خودش را می‌گیرد.

### `Prism.query(key, params?): Promise<Result>`
مثل `data` ولی نتیجه‌ی کامل:

```js
{ columns: [{ name, type }], rows: [...], rowCount, truncated, cached }
```

## فیلترها

### `Prism.filters(): object`
مقدار فعلی همه‌ی فیلترها.

### `Prism.onFilterChange(callback)`
وقتی کاربر فیلتری را در نوار بالای داشبورد عوض کند صدا زده می‌شود.

```js
Prism.onFilterChange(() => loadAll());
```

### `Prism.setFilter(key, value)`
فیلتر پلتفرم را از داخل داشبورد عوض می‌کند (مثلاً کلیک روی ستون نمودار برای فیلتر منطقه). `key` باید در `filters` Manifest تعریف شده باشد.

```js
chart.on('click', p => Prism.setFilter('region', p.name));
```

## رویدادهای دیگر

| تابع | زمان فراخوانی |
|---|---|
| `Prism.onRefresh(cb)` | کاربر دکمه‌ی به‌روزرسانی را زد یا زمان به‌روزرسانی خودکار رسید |
| `Prism.onThemeChange(cb)` | کاربر تم روشن/تیره را عوض کرد (ویژگی `data-theme` روی `<html>` هم خودکار عوض می‌شود) |

## سایر

| تابع | توضیح |
|---|---|
| `Prism.user()` | کاربر بیننده |
| `Prism.theme()` | تم فعلی |
| `Prism.accent()` | رنگ شاخص سازمان (مثلاً `#2DD4BF`) که مدیر در تنظیمات انتخاب کرده؛ در CSS هم به صورت `var(--prism-accent)` در دسترس است |
| `Prism.notify(message, level)` | نمایش اعلان در پلتفرم. `level`: `info`، `success`، `warning`، `error` |

## قالب‌بندی فارسی: `Prism.format`

| تابع | ورودی | خروجی |
|---|---|---|
| `number(n, digits?)` | `1234567.5` | `۱٬۲۳۴٬۵۶۷٫۵` |
| `compact(n)` | `341800000000` | `۳۴۱٫۸ میلیارد` |
| `toman(n)` | `12450000` | `۱۲٬۴۵۰٬۰۰۰ تومان` |
| `percent(n, digits?)` | `18.25` | `۱۸٫۳٪` |
| `date(iso)` | `2026-03-21` | `۱۴۰۵/۰۱/۰۱` |
| `month(iso)` | `2026-03-21` | `فروردین ۱۴۰۵` |
| `digits(s)` | `'v1.2'` | `'v۱.۲'` |

## حالت Mock

وقتی فایل خارج از پلتفرم باز شود:

- `Prism.data(key)` سطرهای `sample` همان دیتاست در Manifest را برمی‌گرداند.
- برای داده‌ی Mock بزرگ‌تر می‌توانید قبل از SDK این را تعریف کنید (فقط برای تست محلی و **قبل از آپلود حذف شود**):

```html
<script>window.PRISM_MOCK = { by_region: [ /* ... */ ] };</script>
```

- فیلترها با مقدار `default` شروع می‌شوند و `setFilter` کار می‌کند.
