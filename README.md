# پریزم (Prism) — سامانه میزبانی داشبورد سازمانی

پلتفرمی برای میزبانی داشبوردهایی که تیم‌ها (معمولاً با کمک هوش مصنوعی) به صورت **HTML5** می‌سازند. داشبوردها آپلود می‌شوند، از طریق یک **اینترفیس Binding** به داده‌های واقعی سازمان وصل می‌شوند و با **احراز هویت، مدیریت کاربران و دسترسی نقش‌محور** در اختیار کاربران قرار می‌گیرند.

## قابلیت‌ها

| بخش | قابلیت |
|---|---|
| **میزبانی داشبورد** | آپلود HTML یا ZIP، بررسی خودکار (Manifest، فایل‌های غیرمجاز، CDN، fetch)، نسخه‌گذاری و بازگشت به نسخه قبل، پیش‌نمایش، انتشار، علاقه‌مندی، دسته و برچسب |
| **لایه نمایش** | Viewer با iframe ایزوله (sandbox + CSP)، نوار فیلتر خودکار از Manifest (لیست، چندانتخابی، متن، عدد، تاریخ، بازه)، فیلتر با کلیک از داخل داشبورد، به‌روزرسانی خودکار، تمام‌صفحه و حالت کیوسک (`?kiosk=1`)، تم روشن/تیره |
| **موتور داده** | PostgreSQL، Amazon Redshift، CockroachDB، TimescaleDB، MySQL، MariaDB، SQL Server، Oracle، SQLite، MongoDB، ClickHouse، REST/JSON API — با رمزنگاری AES‑256‑GCM اطلاعات اتصال، حالت فقط‌خواندنی، timeout و سقف سطر، connection pool، مرور ساختار جدول‌ها |
| **دیتاست** | کوئری ذخیره‌شده با پارامتر امن (`{{param}}` → bind parameter بومی هر پایگاه داده)، پارامتر چندمقداری، **امنیت سطح سطر** بر اساس ویژگی کاربر (`{{user.region}}`)، کش با TTL |
| **ETL پایه** | منبع: کوئری روی هر اتصال (با بارگذاری افزایشی)، فایل CSV/Excel/JSON، جدول انبار داده، دیتاست · ۱۷ گام تبدیل: انتخاب/تغییر نام/حذف ستون، فیلتر، تبدیل نوع، ستون محاسباتی (زبان فرمول امن)، گروه‌بندی و تجمیع، Join، Union، حذف تکراری، مرتب‌سازی، محدودسازی، پر کردن خالی‌ها، پاکسازی متن فارسی، تبدیل تاریخ شمسی↔میلادی، Pivot، SQL · مقصد: انبار داده داخلی یا PostgreSQL/MySQL/SQLite با حالت Replace/Append/Upsert · زمان‌بندی cron (به وقت تهران)، زنجیره وابستگی، تلاش مجدد، تاریخچه و گزارش اجرا، پیش‌نمایش هر گام، اعلان شکست |
| **احراز هویت** | ورود با نام کاربری/ایمیل، bcrypt، JWT در کوکی httpOnly + SameSite=Strict، محافظت CSRF، قفل حساب پس از تلاش ناموفق، rate limit، سیاست رمز، اجبار تغییر رمز موقت، ابطال نشست‌ها با تغییر رمز یا غیرفعال‌سازی |
| **مدیریت کاربران** | ساخت/ویرایش/غیرفعال‌سازی/حذف، رمز موقت خودکار، بازنشانی رمز، باز کردن قفل، واحد سازمانی، ویژگی‌های کاربر برای امنیت سطح سطر، جلوگیری از حذف آخرین مدیر |
| **مدیریت دسترسی** | ۲۰ مجوز در ۷ گروه با ماتریس چک‌باکسی، ۴ نقش پیش‌فرض (مدیر سیستم، مهندس داده، سازنده داشبورد، بیننده) و نقش سفارشی، دسترسی سطح منبع برای هر داشبورد (مشاهده/ویرایش)، دیتاست و اتصال |
| **ممیزی** | گزارش کامل رویدادها (ورود، تغییر دسترسی، آپلود، انتشار، اجرای کوئری و ETL، مشاهده داشبورد) با فیلتر و خروجی CSV |
| **راهنمای سازندگان** | استاندارد ساخت، مرجع SDK، مشخصات Manifest، پرامپت آماده برای AI، چک‌لیست، داشبورد نمونه و SDK قابل دانلود — داخل خود پنل |

رابط کاربری کاملاً فارسی و راست‌چین است و با سیستم طراحی [VibeFarsi](https://vibefarsi.ir) (تم «گرافیت» برای حالت تیره و «کاغذ» برای حالت روشن، React + Tailwind v4 + lucide) ساخته شده است.

## راه‌اندازی سریع با Docker

```bash
cp .env.example .env        # رمز مدیر اولیه را تنظیم کنید
docker compose up -d --build
```

سپس `http://localhost:8080` را باز کنید و با نام کاربری `admin` و رمز `PRISM_ADMIN_PASSWORD` وارد شوید (در اولین ورود باید رمز را عوض کنید).

- همه داده‌ها (متادیتا، انبار داده، داشبوردهای آپلودی، فایل‌ها، کلیدهای رمزنگاری) در volume `prism-data` (مسیر `/data`) نگه داشته می‌شوند. **از این volume پشتیبان بگیرید.**
- پایگاه‌های داده نمونه برای آزمون موتور اتصال: `docker compose --profile samples up -d` (PostgreSQL و MySQL؛ در پریزم میزبان `postgres` یا `mysql`).
- اگر شبکه شما بازرسی TLS دارد: `docker build --secret id=ca,src=corp-ca.crt .`

### پشت reverse proxy با HTTPS

`PRISM_SECURE_COOKIES=true` و `TRUST_PROXY=true` را در `.env` بگذارید. نمونه nginx:

```nginx
location / {
  proxy_pass http://127.0.0.1:8080;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
  client_max_body_size 30m;
}
```

## اتصال به پایگاه داده روی سرور دیگر

پریزم به هر پایگاه داده‌ای که از سرور آن قابل دسترسی باشد وصل می‌شود؛ کافی است در فرم اتصال، **نشانی IP یا نام دامنه** و درگاه سرور پایگاه داده را وارد کنید.

| وضعیت شبکه | تنظیم |
|---|---|
| سرور پایگاه داده از سرور پریزم قابل دسترسی است | میزبان = IP/نام سرور (مثلاً `10.0.5.20` یا `db.company.local`) |
| پایگاه داده روی همان ماشینی است که Docker اجرا می‌شود | میزبان = `host.docker.internal` (در compose تنظیم شده است) |
| پایگاه داده پشت فایروال است یا فقط روی شبکه داخلی خودش گوش می‌دهد | **تونل SSH** را روشن کنید: میزبان/کاربر/رمز یا کلید SSH سرور واسط (bastion)، و در «میزبان» نشانی پایگاه داده از دید آن سرور (مثلاً `127.0.0.1`) |
| ارتباط رمزنگاری‌شده | گزینه SSL (PostgreSQL/MySQL) یا Encrypt (SQL Server) |

تونل SSH برای PostgreSQL و هم‌خانواده‌ها، MySQL/MariaDB، SQL Server و Oracle در دسترس است. فایروال سرور پایگاه داده باید درگاه آن (مثلاً ۵۴۳۲، ۳۳۰۶، ۱۴۳۳، ۱۵۲۱) را برای IP سرور پریزم باز کند، یا فقط درگاه SSH برای حالت تونل.

**آزموده‌شده روی سرور واقعی:** PostgreSQL 16، MariaDB 10.11 (پروتکل MySQL) و SQL Server 2022 — هم اتصال مستقیم از کانتینر Docker به سرور دیگر و هم از طریق تونل SSH؛ شامل آزمون اتصال، مرور ساختار، دیتاست با پارامتر تکی و چندمقداری، جلوگیری از تزریق SQL، بارگذاری ETL (Replace و Upsert) و نمایش در داشبورد.

## تنظیمات (متغیرهای محیطی)

| متغیر | پیش‌فرض | توضیح |
|---|---|---|
| `PORT` | `8080` | درگاه سرور |
| `PRISM_DATA_DIR` | `./storage` (در Docker: `/data`) | مسیر داده‌ها |
| `PRISM_ADMIN_EMAIL` / `PRISM_ADMIN_PASSWORD` | `admin@prism.local` / `Admin@12345` | مدیر اولیه (فقط در اولین اجرا) |
| `PRISM_JWT_SECRET` / `PRISM_ENCRYPTION_KEY` | تولید خودکار در مسیر داده | کلید نشست و کلید رمزنگاری اطلاعات اتصال |
| `PRISM_SECURE_COOKIES` | `false` | کوکی فقط روی HTTPS |
| `TRUST_PROXY` | — | برای IP درست پشت proxy |
| `PRISM_DEMO` | `on` | پایگاه داده و داشبورد نمونه فروش |
| `PRISM_SCHEDULER` | `on` | زمان‌بند ETL |
| `PRISM_QUERY_MAX_ROWS` | `50000` | سقف سطر هر کوئری |
| `PRISM_QUERY_TIMEOUT_MS` | `30000` | timeout کوئری |
| `PRISM_MAX_UPLOAD_MB` | `25` | حداکثر حجم بسته داشبورد |
| `PRISM_SQLITE_ROOTS` | — | مسیرهای مجاز (جداشده با `:`) برای اتصال SQLite |
| `TZ` | `Asia/Tehran` | منطقه زمانی زمان‌بند |

## توسعه

```bash
npm install && npm --prefix web install
npm run dev:server        # API روی 8080
npm run dev:web           # پنل روی 5173 (proxy به API)
npm test                  # ۲۱ آزمون: موتور داده، ETL، بارگذاری، احراز هویت، RBAC، RLS
npm run build && npm start
```

## معماری

```
مرورگر (پنل React)
  │  کوکی نشست + هدر CSRF
  ▼
Express API ──► احراز هویت ─► RBAC + دسترسی سطح منبع ─► Audit
  │
  ├─► موتور داده ─► درایورها (pg, mysql2, mssql, oracledb, mongodb, ClickHouse HTTP, REST, node:sqlite)
  ├─► دیتاست‌ها ─► پارامتر امن + RLS + کش
  ├─► ETL ─► استخراج ─► گام‌ها ─► بارگذاری (انبار داده / پایگاه مقصد) ─► دیتاست خودکار
  └─► میزبانی ─► /hosted/<توکن امضاشده>/…  (CSP: sandbox, connect-src 'none')

داشبورد آپلودی (iframe ایزوله) ◄── postMessage ──► Viewer پنل ──► POST /api/dashboards/:id/data
```

**مدل امنیتی داشبوردهای آپلودی:** هر داشبورد در iframe با `sandbox="allow-scripts"` (بدون `allow-same-origin`) و هدر CSP با دستور `sandbox` و `connect-src 'none'` اجرا می‌شود؛ بنابراین مبدأ آن opaque است، به کوکی و API پلتفرم دسترسی ندارد و هیچ درخواست شبکه‌ای نمی‌تواند بفرستد. تنها مسیر داده، SDK و پیام‌هایی است که Viewer با دسترسی خودِ کاربر به سرور می‌فرستد و سرور فقط دیتاست‌های متصل به همان داشبورد را اجرا می‌کند.

### ساختار پروژه

```
server/
  index.js            راه‌اندازی Express، مسیرها، سرو پنل و vendor
  store.js            SQLite متادیتا + migration
  seed.js             نقش‌ها، مدیر اولیه، انبار داده، داده و داشبورد نمونه
  auth/               نشست، مجوزها، دسترسی سطح منبع
  connectors/         موتور داده: درایورها، پارامتر امن، گارد فقط‌خواندنی، نویسنده SQL
  datasets/           اجرای دیتاست با RLS و کش
  etl/                استخراج، گام‌ها، زبان فرمول، تاریخ شمسی، اجرا و زمان‌بند
  hosting/            بررسی بسته آپلودی، سرو ایزوله با توکن امضاشده
  routes/             API ها
sdk/prism-sdk.js      SDK داشبوردها (bridge + حالت Mock)
sdk/examples/         داشبورد نمونه
docs/builder/         اسناد سازندگان (در پنل نمایش داده می‌شود)
web/                  پنل React + Tailwind v4 (کامپوننت‌های VibeFarsi)
test/                 آزمون‌ها
```

### افزودن یک پایگاه داده جدید

یک فایل در `server/connectors/` بسازید که این شیء را export کند و در `connectors/index.js` ثبت کنید؛ فرم اتصال در پنل خودکار ساخته می‌شود:

```js
export const myDb = {
  type: 'mydb', label: 'My DB', family: 'sql', language: 'sql', bindStyle: 'question',
  fields: [{ name: 'host', type: 'text', required: true }, { name: 'password', type: 'password', secret: true }],
  async query(cfg, sql, values, ctx) { /* bindSql(sql, values, 'question') → { columns, rows } */ },
  async test(cfg, ctx) { return { version: '…' }; },
  async schema(cfg, ctx) { return [{ name: 'table', kind: 'table', columns: [{ name, type }] }]; },
  async write(cfg, ctx, spec) { /* اختیاری: برای مقصد ETL */ },
  async dispose(key) { /* بستن pool */ },
};
```
