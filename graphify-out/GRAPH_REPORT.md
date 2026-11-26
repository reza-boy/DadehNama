# Graph Report - prism  (2026-11-26)

## Corpus Check
- 105 files · ~65,402 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 5 file(s) not represented in the graph (top: (none) 3, .example 1, .css 1)

## Summary
- 838 nodes · 2904 edges · 34 communities (32 shown, 2 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 8 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `5f2845fa`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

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
- datasets.js
- Button
- layout.tsx
- upload.js
- web/package.json
- format.ts
- one
- seed.js
- postgres.js
- DashboardView.tsx
- مرجع Prism SDK
- 1. Rulebook
- connectors/index.js
- Roles.tsx
- compilerOptions
- استاندارد ساخت داشبورد برای پریزم
- پریزم (Prism) — سامانه میزبانی داشبورد سازمانی
- مشخصات Manifest
- toast.tsx
- چک‌لیست قبل از آپلود
- dashboard-stats.tsx
- badRequest
- .mcp.json
- پرامپت آماده برای دستیار هوش مصنوعی

## God Nodes (most connected - your core abstractions)
1. `cn()` - 88 edges
2. `badRequest()` - 62 edges
3. `Button()` - 55 edges
4. `fa()` - 53 edges
5. `ErrorBox()` - 42 edges
6. `react` - 41 edges
7. `useAuth()` - 40 edges
8. `get()` - 39 edges
9. `Input()` - 38 edges
10. `one()` - 37 edges

## Surprising Connections (you probably didn't know these)
- `open()` --calls--> `badRequest()`  [EXTRACTED]
  server/connectors/tunnel.js → server/lib/http.js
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

## Communities (34 total, 2 thin omitted)

### Community 0 - "badRequest"
Cohesion: 0.15
Nodes (26): multer, invalidateDatasetCache(), execute(), helpers(), isValidCron(), loadPipeline(), previewPipeline(), running (+18 more)

### Community 1 - "package.json"
Cohesion: 0.05
Nodes (52): dependencies, bcryptjs@^3.0.3, compression@^1.8.2, cookie-parser@^1.4.7, csv-parse@^7.0.3, echarts@^5.6.0, exceljs@^4.4.0, express@^5.3.0 (+44 more)

### Community 2 - "server/index.js"
Cohesion: 0.11
Nodes (32): express, ALL_PERMISSIONS, DEFAULT_ROLES, PERMISSION_GROUPS, authenticate(), clearSession(), COOKIE, CSRF_HEADER (+24 more)

### Community 3 - "cn"
Cohesion: 0.13
Nodes (34): lucide-react, Principals, ResultTable(), Card(), CardContent(), CardDescription(), CardHeader(), CardTitle() (+26 more)

### Community 4 - "PipelineEdit.tsx"
Cohesion: 0.11
Nodes (39): AccessEntry, CodeArea(), KeyValueEditor(), CheckboxGroup(), Column, Field(), Input(), InputProps (+31 more)

### Community 5 - "prism"
Cohesion: 0.05
Nodes (42): path, required, MYSQL_DATABASE, MYSQL_PASSWORD, MYSQL_ROOT_PASSWORD, MYSQL_USER, POSTGRES_DB, POSTGRES_PASSWORD (+34 more)

### Community 6 - "DashboardManage.tsx"
Cohesion: 0.14
Nodes (29): react, AccessEditor(), loadPrincipals(), AlertDialog(), AlertDialogProps, Variant, variants, Dialog() (+21 more)

### Community 7 - "jalali.ts"
Cohesion: 0.11
Nodes (34): BarChart(), ChartProps, compactFa(), jalaliDayLabels(), jalaliWeekLabels(), LineChart(), Point, Sparkline() (+26 more)

### Community 8 - "steps.js"
Cohesion: 0.10
Nodes (26): compile(), evaluate(), FUNCS, FUNCTION_NAMES, parse(), expr(), primary(), PREC (+18 more)

### Community 9 - "datasets.js"
Cohesion: 0.24
Nodes (12): accessEntries(), accessLevel(), RANK, setAccessEntries(), can(), canUseConnection(), dashboardAccess(), canUseDataset() (+4 more)

### Community 10 - "Button"
Cohesion: 0.24
Nodes (36): ErrorBox(), LoadingBlock(), PageHeader(), SectionCard(), useAsync(), Badge(), Button(), EmptyState() (+28 more)

### Community 11 - "layout.tsx"
Cohesion: 0.12
Nodes (27): AppLayout(), Brand(), NAV, Nav(), NavItem, Notifications(), DropdownMenu(), DropdownMenuProps (+19 more)

### Community 12 - "upload.js"
Cohesion: 0.11
Nodes (23): config, dataDir, root, HOST_SECRET, HOSTED_CSP, hostedHandler(), MIME, signHostedUrl() (+15 more)

### Community 13 - "web/package.json"
Cohesion: 0.09
Nodes (27): marked, react-dom, tailwindcss, @tailwindcss/vite, vite, @vitejs/plugin-react, dependencies, @fontsource/vazirmatn@^5.3.0 (+19 more)

### Community 14 - "format.ts"
Cohesion: 0.39
Nodes (7): dateFmt, dateTimeFmt, faBytes(), faDate(), faDateTime(), parseServerDate(), relTime()

### Community 15 - "one"
Cohesion: 0.19
Nodes (19): request(), parseJSON(), afterVersionChange(), bindingMap(), checkBindings(), currentVersion(), loadDashboard(), serialize() (+11 more)

### Community 16 - "seed.js"
Cohesion: 0.16
Nodes (18): hashPassword(), encrypt(), buildDemoDatabase(), CHANNELS, DEMO_DATASETS, FIRST, LAST, P_REGION (+10 more)

### Community 17 - "postgres.js"
Cohesion: 0.06
Nodes (45): clients, flatten(), mongoConnector, plain(), mssqlConnector, pools, base, connConfig() (+37 more)

### Community 18 - "DashboardView.tsx"
Cohesion: 0.12
Nodes (22): react-router-dom, ButtonProps, Size, sizes, Variant, variants, api(), ApiError (+14 more)

### Community 19 - "مرجع Prism SDK"
Cohesion: 0.12
Nodes (15): `Prism.data(key, params?): Promise<Row[]>`, `Prism.filters(): object`, `Prism.isMock: boolean`, `Prism.onFilterChange(callback)`, `Prism.query(key, params?): Promise<Result>`, `Prism.ready(): Promise<Context>`, `Prism.setFilter(key, value)`, حالت Mock (+7 more)

### Community 20 - "1. Rulebook"
Cohesion: 0.13
Nodes (14): 1. Rulebook, 2. Agent block, 3. Done checklist, Color, Content, Icons, Layout and loading, Motion and micro-interactions (+6 more)

### Community 21 - "connectors/index.js"
Cohesion: 0.19
Nodes (23): clickhouseConnector, connectionSchema(), CONNECTORS, contextFor(), describeConnectors(), disposeConnection(), getConnector(), maskConfig() (+15 more)

### Community 22 - "Roles.tsx"
Cohesion: 0.16
Nodes (11): Checkbox(), CheckboxGroupProps, CheckboxProps, AUDIT_LABELS, PERMISSION_GROUP_LABELS, PERMISSION_LABELS, RUN_STATUS, SCHEDULE_PRESETS (+3 more)

### Community 23 - "compilerOptions"
Cohesion: 0.14
Nodes (13): compilerOptions, allowJs, baseUrl, jsx, lib, module, moduleResolution, noEmit (+5 more)

### Community 24 - "استاندارد ساخت داشبورد برای پریزم"
Cohesion: 0.18
Nodes (10): استاندارد ساخت داشبورد برای پریزم, الگوی پایه, خلاصه در یک نگاه, داشبوردهای ساخته‌شده با «runtime» دستیار هوش مصنوعی, ساختار بسته, قواعد طراحی (فارسی و راست‌چین), محیط اجرا و محدودیت‌های امنیتی, نسخه‌گذاری (+2 more)

### Community 28 - "پریزم (Prism) — سامانه میزبانی داشبورد سازمانی"
Cohesion: 0.18
Nodes (10): اتصال به پایگاه داده روی سرور دیگر, افزودن یک پایگاه داده جدید, تنظیمات (متغیرهای محیطی), توسعه, راه‌اندازی سریع با Docker, ساختار پروژه, قابلیت‌ها, معماری (+2 more)

### Community 30 - "مشخصات Manifest"
Cohesion: 0.25
Nodes (7): `datasets[]`, `filters[]`, دیتاست سمت پلتفرم, ساختار کامل, فیلدهای سطح بالا, مشخصات Manifest, نکته‌ها

### Community 32 - "toast.tsx"
Cohesion: 0.29
Nodes (7): Ctx, icons, Toast, ToastCard(), ToastCtx, ToastProvider(), ToastProviderProps

### Community 33 - "چک‌لیست قبل از آپلود"
Cohesion: 0.29
Nodes (6): اجرا, داده, ساختار, ظاهر, پس از آپلود, چک‌لیست قبل از آپلود

### Community 34 - "dashboard-stats.tsx"
Cohesion: 0.43
Nodes (5): DashboardStat, DashboardStats(), Stat(), StatProps, faPercent()

### Community 35 - "badRequest"
Cohesion: 0.20
Nodes (19): loadConnection(), extractParamNames(), assertReadOnlySql(), assertSafeMongo(), MONGO_FORBIDDEN, stripSql(), applyRls(), cache (+11 more)

### Community 36 - ".mcp.json"
Cohesion: 0.50
Nodes (3): graphify-mcp, graphify, vibefarsi

## Knowledge Gaps
- **1 isolated node(s):** `graphify-mcp`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 280 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `DashboardManage.tsx` to `toast.tsx`, `cn`, `PipelineEdit.tsx`, `jalali.ts`, `Button`, `layout.tsx`, `web/package.json`, `DashboardView.tsx`, `Roles.tsx`?**
  _High betweenness centrality (0.174) - this node is a cross-community bridge._
- **What connects `graphify-mcp` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.05079825834542816 - nodes in this community are weakly interconnected._
- **Should `server/index.js` be split into smaller, more focused modules?**
  _Cohesion score 0.10963455149501661 - nodes in this community are weakly interconnected._
- **Should `cn` be split into smaller, more focused modules?**
  _Cohesion score 0.1322849213691027 - nodes in this community are weakly interconnected._
- **Should `PipelineEdit.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.11008325624421832 - nodes in this community are weakly interconnected._
- **Should `prism` be split into smaller, more focused modules?**
  _Cohesion score 0.046511627906976744 - nodes in this community are weakly interconnected._