# Graph Report - prism  (2026-11-26)

## Corpus Check
- 104 files · ~64,130 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 5 file(s) not represented in the graph (top: (none) 3, .example 1, .css 1)

## Summary
- 824 nodes · 2873 edges · 38 communities (36 shown, 2 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 8 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- badRequest
- package.json
- server/index.js
- cn
- PipelineEdit.tsx
- prism
- DashboardManage.tsx
- jalali.ts
- steps.js
- dashboards.js
- main.tsx
- layout.tsx
- upload.js
- web/package.json
- fa
- Button
- seed.js
- params.js
- DatasetEdit.tsx
- مرجع Prism SDK
- 1. Rulebook
- connectors/index.js
- sqlite.js
- compilerOptions
- استاندارد ساخت داشبورد برای پریزم
- mongodb.js
- postgres.js
- پریزم (Prism) — سامانه میزبانی داشبورد سازمانی
- DashboardView.tsx
- مشخصات Manifest
- mysql.js
- toast.tsx
- چک‌لیست قبل از آپلود
- dashboard-stats.tsx
- readonly.js
- .mcp.json
- پرامپت آماده برای دستیار هوش مصنوعی

## God Nodes (most connected - your core abstractions)
1. `cn()` - 88 edges
2. `badRequest()` - 60 edges
3. `Button()` - 55 edges
4. `fa()` - 53 edges
5. `ErrorBox()` - 42 edges
6. `react` - 41 edges
7. `useAuth()` - 40 edges
8. `get()` - 39 edges
9. `Input()` - 38 edges
10. `one()` - 37 edges

## Surprising Connections (you probably didn't know these)
- `chQuery()` --calls--> `HttpError`  [EXTRACTED]
  server/connectors/clickhouse.js → server/lib/http.js
- `sampleColumns()` --calls--> `executeDataset()`  [EXTRACTED]
  server/routes/datasets.js → server/datasets/service.js
- `createApp()` --indirect_call--> `hostedHandler()`  [INFERRED]
  server/index.js → server/hosting/serve.js
- `cleanPerms()` --calls--> `badRequest()`  [EXTRACTED]
  server/routes/roles.js → server/lib/http.js
- `cleanAttributes()` --calls--> `badRequest()`  [EXTRACTED]
  server/routes/users.js → server/lib/http.js

## Import Cycles
- None detected.

## Communities (38 total, 2 thin omitted)

### Community 0 - "badRequest"
Cohesion: 0.11
Nodes (46): multer, loadConnection(), extractParamNames(), request(), applyRls(), cache, coerce(), executeDataset() (+38 more)

### Community 1 - "package.json"
Cohesion: 0.05
Nodes (49): dependencies, bcryptjs@^3.0.3, compression@^1.8.2, cookie-parser@^1.4.7, csv-parse@^7.0.3, echarts@^5.6.0, exceljs@^4.4.0, express@^5.3.0 (+41 more)

### Community 2 - "server/index.js"
Cohesion: 0.11
Nodes (34): express, ALL_PERMISSIONS, DEFAULT_ROLES, PERMISSION_GROUPS, authenticate(), clearSession(), COOKIE, CSRF_HEADER (+26 more)

### Community 3 - "cn"
Cohesion: 0.13
Nodes (32): lucide-react, Principals, ResultTable(), CardContent(), CardDescription(), CardHeader(), CardTitle(), DataTable() (+24 more)

### Community 4 - "PipelineEdit.tsx"
Cohesion: 0.10
Nodes (35): CodeArea(), Checkbox(), CheckboxGroup(), CheckboxGroupProps, CheckboxProps, Field(), Input(), InputProps (+27 more)

### Community 5 - "prism"
Cohesion: 0.05
Nodes (41): path, required, MYSQL_DATABASE, MYSQL_PASSWORD, MYSQL_ROOT_PASSWORD, MYSQL_USER, POSTGRES_DB, POSTGRES_PASSWORD (+33 more)

### Community 6 - "DashboardManage.tsx"
Cohesion: 0.16
Nodes (32): react-router-dom, AccessEditor(), loadPrincipals(), SectionCard(), Ctx, Tabs(), TabsContent(), TabsCtx (+24 more)

### Community 7 - "jalali.ts"
Cohesion: 0.11
Nodes (35): BarChart(), ChartProps, compactFa(), jalaliDayLabels(), jalaliWeekLabels(), LineChart(), Point, Sparkline() (+27 more)

### Community 8 - "steps.js"
Cohesion: 0.10
Nodes (26): compile(), evaluate(), FUNCS, FUNCTION_NAMES, parse(), expr(), primary(), PREC (+18 more)

### Community 9 - "dashboards.js"
Cohesion: 0.15
Nodes (27): accessEntries(), accessLevel(), RANK, setAccessEntries(), can(), requireAnyPerm(), requirePerm(), forbidden() (+19 more)

### Community 10 - "main.tsx"
Cohesion: 0.20
Nodes (23): react, ErrorBox(), LoadingBlock(), PageHeader(), ButtonProps, Size, sizes, Variant (+15 more)

### Community 11 - "layout.tsx"
Cohesion: 0.12
Nodes (26): AppLayout(), Brand(), NAV, Nav(), NavItem, DropdownMenu(), DropdownMenuProps, MenuItem (+18 more)

### Community 12 - "upload.js"
Cohesion: 0.11
Nodes (21): jsonwebtoken, config, dataDir, root, HOST_SECRET, HOSTED_CSP, hostedHandler(), MIME (+13 more)

### Community 13 - "web/package.json"
Cohesion: 0.09
Nodes (27): marked, react-dom, tailwindcss, @tailwindcss/vite, vite, @vitejs/plugin-react, dependencies, @fontsource/vazirmatn@^5.3.0 (+19 more)

### Community 14 - "fa"
Cohesion: 0.26
Nodes (19): useAsync(), Notifications(), Badge(), get(), cellText(), dateFmt, dateTimeFmt, faBytes() (+11 more)

### Community 15 - "Button"
Cohesion: 0.21
Nodes (15): KeyValueEditor(), AlertDialog(), AlertDialogProps, Button(), Column, Dialog(), DialogProps, SwitchProps (+7 more)

### Community 16 - "seed.js"
Cohesion: 0.17
Nodes (18): writeBundle(), storeVersion(), buildDemoDatabase(), CHANNELS, DEMO_DATASETS, ensureSeeded(), FIRST, LAST (+10 more)

### Community 17 - "params.js"
Cohesion: 0.16
Nodes (12): chQuery(), clickhouseConnector, mssqlConnector, pools, oracleConnector, pools, bindJson(), bindSql() (+4 more)

### Community 18 - "DatasetEdit.tsx"
Cohesion: 0.18
Nodes (14): AccessEntry, api(), ApiError, del(), Opts, patch(), setUnauthorizedHandler(), applyTheme() (+6 more)

### Community 19 - "مرجع Prism SDK"
Cohesion: 0.12
Nodes (15): `Prism.data(key, params?): Promise<Row[]>`, `Prism.filters(): object`, `Prism.isMock: boolean`, `Prism.onFilterChange(callback)`, `Prism.query(key, params?): Promise<Result>`, `Prism.ready(): Promise<Context>`, `Prism.setFilter(key, value)`, حالت Mock (+7 more)

### Community 20 - "1. Rulebook"
Cohesion: 0.13
Nodes (14): 1. Rulebook, 2. Agent block, 3. Done checklist, Color, Content, Icons, Layout and loading, Motion and micro-interactions (+6 more)

### Community 21 - "connectors/index.js"
Cohesion: 0.30
Nodes (14): connectionSchema(), CONNECTORS, contextFor(), describeConnectors(), disposeConnection(), getConnector(), maskConfig(), normalizeConfig() (+6 more)

### Community 22 - "sqlite.js"
Cohesion: 0.22
Nodes (10): allowedRoots(), open(), resolveSqlitePath(), SPECIAL, sqliteConnector, DIALECTS, inferColumns(), inferType() (+2 more)

### Community 23 - "compilerOptions"
Cohesion: 0.14
Nodes (13): compilerOptions, allowJs, baseUrl, jsx, lib, module, moduleResolution, noEmit (+5 more)

### Community 24 - "استاندارد ساخت داشبورد برای پریزم"
Cohesion: 0.18
Nodes (10): استاندارد ساخت داشبورد برای پریزم, الگوی پایه, خلاصه در یک نگاه, داشبوردهای ساخته‌شده با «runtime» دستیار هوش مصنوعی, ساختار بسته, قواعد طراحی (فارسی و راست‌چین), محیط اجرا و محدودیت‌های امنیتی, نسخه‌گذاری (+2 more)

### Community 26 - "mongodb.js"
Cohesion: 0.24
Nodes (7): clients, flatten(), mongoConnector, plain(), parseJsonQuery(), restConnector, toRows()

### Community 27 - "postgres.js"
Cohesion: 0.20
Nodes (10): base, clientConfig(), cockroach, fields, getPool(), pools, postgres, redshift (+2 more)

### Community 28 - "پریزم (Prism) — سامانه میزبانی داشبورد سازمانی"
Cohesion: 0.20
Nodes (9): افزودن یک پایگاه داده جدید, تنظیمات (متغیرهای محیطی), توسعه, راه‌اندازی سریع با Docker, ساختار پروژه, قابلیت‌ها, معماری, پریزم (Prism) — سامانه میزبانی داشبورد سازمانی (+1 more)

### Community 29 - "DashboardView.tsx"
Cohesion: 0.27
Nodes (8): Variant, variants, DashboardViewPage(), FilterControl(), FilterDef, initialFilters(), toParams(), View

### Community 30 - "مشخصات Manifest"
Cohesion: 0.25
Nodes (7): `datasets[]`, `filters[]`, دیتاست سمت پلتفرم, ساختار کامل, فیلدهای سطح بالا, مشخصات Manifest, نکته‌ها

### Community 31 - "mysql.js"
Cohesion: 0.29
Nodes (7): base, connConfig(), fields, getPool(), mariadb, mysqlConnector, pools

### Community 32 - "toast.tsx"
Cohesion: 0.29
Nodes (7): Ctx, icons, Toast, ToastCard(), ToastCtx, ToastProvider(), ToastProviderProps

### Community 33 - "چک‌لیست قبل از آپلود"
Cohesion: 0.29
Nodes (6): اجرا, داده, ساختار, ظاهر, پس از آپلود, چک‌لیست قبل از آپلود

### Community 34 - "dashboard-stats.tsx"
Cohesion: 0.43
Nodes (5): DashboardStat, DashboardStats(), Stat(), StatProps, faPercent()

### Community 35 - "readonly.js"
Cohesion: 0.50
Nodes (4): assertReadOnlySql(), assertSafeMongo(), MONGO_FORBIDDEN, stripSql()

### Community 36 - ".mcp.json"
Cohesion: 0.50
Nodes (3): graphify-mcp, graphify, vibefarsi

## Knowledge Gaps
- **1 isolated node(s):** `graphify-mcp`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 274 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `main.tsx` to `toast.tsx`, `cn`, `PipelineEdit.tsx`, `DashboardManage.tsx`, `jalali.ts`, `layout.tsx`, `web/package.json`, `fa`, `Button`, `DatasetEdit.tsx`, `DashboardView.tsx`?**
  _High betweenness centrality (0.175) - this node is a cross-community bridge._
- **What connects `graphify-mcp` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `badRequest` be split into smaller, more focused modules?**
  _Cohesion score 0.11137254901960784 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.053061224489795916 - nodes in this community are weakly interconnected._
- **Should `server/index.js` be split into smaller, more focused modules?**
  _Cohesion score 0.1072463768115942 - nodes in this community are weakly interconnected._
- **Should `cn` be split into smaller, more focused modules?**
  _Cohesion score 0.13434343434343435 - nodes in this community are weakly interconnected._
- **Should `PipelineEdit.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.10077519379844961 - nodes in this community are weakly interconnected._