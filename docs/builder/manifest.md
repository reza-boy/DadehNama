# مشخصات Manifest

Manifest قرارداد بین داشبورد و پلتفرم است: داشبورد چه داده‌هایی لازم دارد و چه فیلترهایی به کاربر نشان داده شود.

دو روش قرار دادن (یکی کافی است؛ اگر هر دو باشد فایل اولویت دارد):

```html
<script type="application/prism-manifest"> { ... } </script>
```

یا فایل `prism.manifest.json` در ریشه‌ی بسته.

> روش داخل HTML پیشنهاد می‌شود چون حالت Mock فقط آن را می‌خواند.

## ساختار کامل

```json
{
  "name": "داشبورد فروش",
  "description": "نمای کلی فروش",
  "version": "1.0.0",
  "author": "تیم داده",
  "refreshInterval": 300,
  "filters": [
    { "key": "region", "type": "select", "label": "منطقه", "default": null,
      "optionsFrom": { "dataset": "regions", "value": "value", "label": "label" } },
    { "key": "year", "type": "select", "label": "سال",
      "options": [ { "value": "2025", "label": "۲۰۲۵" }, { "value": "2026", "label": "۲۰۲۶" } ] },
    { "key": "period", "type": "daterange", "label": "بازه زمانی" }
  ],
  "datasets": [
    { "key": "monthly", "label": "روند ماهانه", "description": "درآمد هر ماه",
      "columns": ["month", { "name": "revenue", "type": "number" }],
      "params": ["region", "year"],
      "sample": [ { "month": "2026-01-15", "revenue": 4100000000 } ] }
  ]
}
```

## فیلدهای سطح بالا

| فیلد | الزامی | توضیح |
|---|---|---|
| `name` | خیر | عنوان پیش‌فرض داشبورد هنگام آپلود |
| `description` | خیر | توضیح پیش‌فرض |
| `version` | خیر | نسخه‌ی معنایی خودتان |
| `author` | خیر | سازنده |
| `refreshInterval` | خیر | به‌روزرسانی خودکار به ثانیه (حداقل ۳۰). `0` یعنی خاموش |
| `filters` | خیر | فیلترهایی که پلتفرم بالای داشبورد نمایش می‌دهد |
| `datasets` | بله (عملاً) | اسلات‌های داده |

## `datasets[]`

| فیلد | الزامی | توضیح |
|---|---|---|
| `key` | بله | شناسه‌ی لاتین (`^[A-Za-z][A-Za-z0-9_]*$`)، یکتا. همان چیزی که به `Prism.data(key)` می‌دهید |
| `label` | خیر | نام فارسی برای صفحه‌ی اتصال داده |
| `description` | خیر | راهنما برای کسی که دیتاست را وصل می‌کند |
| `columns` | پیشنهادی | ستون‌هایی که داشبورد لازم دارد. هنگام اتصال، نبودنشان در دیتاست خطا نشان داده می‌شود |
| `params` | خیر | نام پارامترهایی که دیتاست باید بپذیرد (معمولاً همان کلید فیلترها) |
| `sample` | پیشنهادی | تا ۲۰۰ سطر نمونه برای حالت Mock |

## `filters[]`

| فیلد | توضیح |
|---|---|
| `key` | شناسه‌ی لاتین؛ با همین نام به‌عنوان پارامتر به دیتاست‌ها فرستاده می‌شود |
| `type` | `select`، `multiselect`، `text`، `number`، `date`، `daterange`، `jalali_year`، `jalali_quarter`، `jalali_month` |
| `label` | عنوان فارسی |
| `default` | مقدار اولیه؛ `null` یعنی «همه» |
| `options` | فهرست ثابت: `[{ "value": "...", "label": "..." }]` |
| `optionsFrom` | گزینه‌ها از یک دیتاست: `{ "dataset": "regions", "value": "value", "label": "label" }` (آن دیتاست هم باید در `datasets` باشد) |

### نکته‌ها

- فیلتر `multiselect` آرایه می‌فرستد؛ در SQL دیتاست از `IN ({{key}})` استفاده کنید و پارامتر را «چندمقداری» تعریف کنید.
- فیلتر `daterange` با کلید `period` دو پارامتر `period_from` و `period_to` می‌فرستد.
- همه انتخابگرهای تاریخ در پنل **شمسی** نمایش داده می‌شوند، ولی مقدار ارسالی همیشه تاریخ میلادی ISO (`2025-10-01`) است؛ کوئری‌های دیتاورهاوس تغییری لازم ندارند.
- فیلترهای دوره شمسی: `jalali_year` (مقدار `1404`)، `jalali_quarter` (`1404-3` = پاییز) و `jalali_month` (`1404-07` = مهر). `default` می‌تواند `current` یا `previous` باشد. پارامتر دیتاست هم‌نام باید از همان نوع باشد؛ سامانه از آن سه تاریخ میلادی می‌سازد:
  `{{period.from}}` (روز اول)، `{{period.to}}` (روز آخر، شامل) و `{{period.end}}` (روز بعد از آخر). نمونه:

  ```sql
  SELECT SUM(amount) FROM sales
  WHERE order_date >= {{period.from}} AND order_date < {{period.end}}
  ```

  ```json
  { "key": "period", "type": "jalali_month", "label": "ماه", "default": "current" }
  ```
- `date` به شکل `YYYY-MM-DD` میلادی ارسال می‌شود.

## دیتاست سمت پلتفرم

کسی که داشبورد را وصل می‌کند، برای هر اسلات یک دیتاست می‌سازد یا انتخاب می‌کند. نمونه‌ی SQL برای اسلات `monthly`:

```sql
SELECT substr(order_date, 1, 7) || '-15' AS month, SUM(amount) AS revenue
FROM sales
WHERE ({{region}} IS NULL OR region = {{region}})
  AND ({{year}} IS NULL OR strftime('%Y', order_date) = {{year}})
GROUP BY 1 ORDER BY 1
```

`{{region}}` به پارامتر امن پایگاه داده تبدیل می‌شود (نه به متن)، پس تزریق SQL ممکن نیست.
