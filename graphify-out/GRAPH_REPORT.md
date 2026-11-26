# Graph Report - prism  (2026-11-26)

## Corpus Check
- 114 files · ~83,703 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 5 file(s) not represented in the graph (top: (none) 3, .example 1, .css 1)

## Summary
- 978 nodes · 3637 edges · 46 communities (45 shown, 1 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 27 edges (avg confidence: 0.87)
- Token cost: 182,235 input · 0 output

## Graph Freshness
- Built from commit: `66caa46d`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- cn
- App Shell & UI Primitives
- Config, Seed & Hosting
- params.js
- Server Dependencies
- monitoring.js
- Charts, Jalali & Formatting
- Docker Compose Services
- runner.js
- Auth Sessions & Permissions
- etl.js
- Web Build Toolchain
- jalali.js
- TypeScript Config
- UI Craft Rules
- RTL Dashboard Design
- Platform Feature Overview
- connectors/index.js
- Sandbox & Build Standard
- SDK Lifecycle & Filters
- Data Binding & RLS
- Builder Workflow & Checklist
- MCP Server Config
- Prism Logo
- date-picker.tsx
- Button
- Connections.tsx
- badRequest
- run
- PipelineEdit.tsx
- DashboardManage.tsx
- jalali-inputs.tsx
- postgres.js
- Roles.tsx
- date-range-picker.tsx
- service.js
- chart.tsx
- calendar.tsx
- layout.tsx
- mysql.js
- api.test.js
- dashboard-stats.tsx
- mssql.js
- oracle.js
- scripts

## God Nodes (most connected - your core abstractions)
1. `cn()` - 104 edges
2. `fa()` - 76 edges
3. `badRequest()` - 63 edges
4. `Button()` - 61 edges
5. `ErrorBox()` - 51 edges
6. `get()` - 51 edges
7. `one()` - 47 edges
8. `react` - 47 edges
9. `useAuth()` - 43 edges
10. `Input()` - 42 edges

## Surprising Connections (you probably didn't know these)
- `Prism SDK Reference` --implements--> `postMessage Bridge between Dashboard iframe and Viewer`  [INFERRED]
  docs/builder/sdk.md → README.md
- `Sandboxed Runtime Restrictions` --semantically_similar_to--> `Uploaded Dashboard Security Model (sandbox iframe + CSP connect-src none)`  [INFERRED] [semantically similar]
  docs/builder/guide.md → README.md
- `load()` --references--> `Prism.data(key, params)`  [INFERRED]
  sdk/examples/sales-dashboard/index.html → docs/builder/sdk.md
- `load()` --references--> `Prism.setFilter(key, value)`  [INFERRED]
  sdk/examples/sales-dashboard/index.html → docs/builder/sdk.md
- `Sales Dashboard Manifest (kpis, monthly, by_region, by_category, by_channel, top_products, regions)` --implements--> `Prism Manifest (dashboard-platform data contract)`  [INFERRED]
  sdk/examples/sales-dashboard/index.html → docs/builder/manifest.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Dashboard isolation security model** — readme_sandbox_security_model, readme_postmessage_bridge, docs_builder_guide_sandbox_runtime, docs_builder_ai_prompt_sandbox_limits [INFERRED 0.85]
- **Manifest slot to platform dataset binding flow** — docs_builder_manifest_prism_manifest, docs_builder_manifest_datasets_slot, docs_builder_manifest_platform_dataset_sql, docs_builder_sdk_prism_data, readme_row_level_security [INFERRED 0.85]
- **Prism SDK dashboard reload lifecycle** — docs_builder_sdk_prism_ready, docs_builder_sdk_prism_onfilterchange, docs_builder_sdk_prism_onrefresh, docs_builder_sdk_prism_onthemechange, sdk_examples_sales_dashboard_index_load [INFERRED 0.85]

## Communities (46 total, 1 thin omitted)

### Community 0 - "cn"
Cohesion: 0.07
Nodes (45): lucide-react, react, AccessEditor(), AccessEntry, loadPrincipals(), Principals, AlertDialogProps, ButtonProps (+37 more)

### Community 1 - "App Shell & UI Primitives"
Cohesion: 0.14
Nodes (49): LoadingBlock(), ResultTable(), useAsync(), BarChart(), DataTable(), DataTableProps, Sort, Pagination() (+41 more)

### Community 2 - "Config, Seed & Hosting"
Cohesion: 0.08
Nodes (31): hashPassword(), config, dataDir, root, allowedRoots(), open(), resolveSqlitePath(), SPECIAL (+23 more)

### Community 3 - "params.js"
Cohesion: 0.18
Nodes (13): clients, flatten(), mongoConnector, plain(), bindJson(), bindSql(), lookup(), PARAM_RE (+5 more)

### Community 4 - "Server Dependencies"
Cohesion: 0.07
Nodes (39): dependencies, bcryptjs@^3.0.3, compression@^1.8.2, cookie-parser@^1.4.7, csv-parse@^7.0.3, echarts@^5.6.0, exceljs@^4.4.0, express@^5.3.0 (+31 more)

### Community 5 - "monitoring.js"
Cohesion: 0.27
Nodes (9): clientErrors, clientRate, dashboardRows(), MON, monitoring, percentile(), queryWindowStats(), since() (+1 more)

### Community 6 - "Charts, Jalali & Formatting"
Cohesion: 0.28
Nodes (15): BREAKS, d2g(), d2j(), div(), FA, faDigits(), formatJalaliNumeric(), g2d() (+7 more)

### Community 7 - "Docker Compose Services"
Cohesion: 0.05
Nodes (42): path, required, MYSQL_DATABASE, MYSQL_PASSWORD, MYSQL_ROOT_PASSWORD, MYSQL_USER, POSTGRES_DB, POSTGRES_PASSWORD (+34 more)

### Community 8 - "runner.js"
Cohesion: 0.11
Nodes (39): loadConnection(), DIALECTS, inferColumns(), inferType(), isValidTableName(), writeRows(), invalidateDatasetCache(), loadDataset() (+31 more)

### Community 9 - "Auth Sessions & Permissions"
Cohesion: 0.11
Nodes (31): authenticate(), clearSession(), COOKIE, CSRF_HEADER, issueSession(), loadUserContext(), requireAnyPerm(), validatePassword() (+23 more)

### Community 10 - "etl.js"
Cohesion: 0.16
Nodes (24): accessEntries(), accessLevel(), RANK, setAccessEntries(), can(), requirePerm(), extractParamNames(), forbidden() (+16 more)

### Community 11 - "Web Build Toolchain"
Cohesion: 0.09
Nodes (27): marked, react-dom, tailwindcss, @tailwindcss/vite, vite, @vitejs/plugin-react, dependencies, @fontsource/vazirmatn@^5.3.0 (+19 more)

### Community 12 - "jalali.js"
Cohesion: 0.12
Nodes (29): compile(), evaluate(), FUNCS, FUNCTION_NAMES, parse(), expr(), primary(), PREC (+21 more)

### Community 13 - "TypeScript Config"
Cohesion: 0.14
Nodes (13): compilerOptions, allowJs, baseUrl, jsx, lib, module, moduleResolution, noEmit (+5 more)

### Community 14 - "UI Craft Rules"
Cohesion: 0.15
Nodes (11): Agent Block for AGENTS.md/CLAUDE.md, Limited Palette, One Accent per Section from Tokens, DevPanel (non-production only), Single Icon Set (lucide-react) with Matched Stroke, Named Motion Patterns and Timing, Touch Targets >=44px and 4px Grid, Single Type Scale and Role-based Line-height, UI Craft Rules for Vibe-coded Interfaces (+3 more)

### Community 15 - "RTL Dashboard Design"
Cohesion: 0.18
Nodes (7): ECharts in RTL (direction ltr, inverse axis, fonts.ready), Persian RTL Design Rules, Prism.format Persian Formatting, base(), load(), Sales Dashboard Manifest (kpis, monthly, by_region, by_category, by_channel, top_products, regions), Sample Sales Dashboard

### Community 16 - "Platform Feature Overview"
Cohesion: 0.17
Nodes (12): Audit Log, Authentication (bcrypt, JWT httpOnly cookie, CSRF), Builder Guide (in-panel docs), Connector Plugin Interface (query/test/schema/write/dispose), Dashboard Hosting (upload, validation, versioning), Data Engine (multi-DB connectors, AES-256-GCM), Docker Compose Deployment, Environment Variables Configuration (+4 more)

### Community 17 - "connectors/index.js"
Cohesion: 0.21
Nodes (24): connectionSchema(), CONNECTORS, connStats, contextFor(), describeConnectors(), disposeConnection(), getConnectionStats(), getConnector() (+16 more)

### Community 19 - "Sandbox & Build Standard"
Cohesion: 0.20
Nodes (8): Sandbox Limits (storage throws SecurityError, no forms/window.open), Prism Dashboard Build Standard, Dashboard Package Structure (index.html, prism.manifest.json, assets), Platform Vendor Libraries (/vendor/prism-sdk.js, echarts, vazirmatn), Dashboard Versioning (draft fallback on unbound slots), Prism Architecture (Express API, connectors, hosting), postMessage Bridge between Dashboard iframe and Viewer, Viewer Presentation Layer (isolated iframe, filter bar, kiosk)

### Community 20 - "SDK Lifecycle & Filters"
Cohesion: 0.25
Nodes (5): SDK Lifecycle Rules (ready, onFilterChange, onRefresh, onThemeChange), Manifest filters[] (select, multiselect, text, number, date, daterange), Prism.ready(), Prism SDK Reference, Prism.setFilter(key, value)

### Community 21 - "Data Binding & RLS"
Cohesion: 0.25
Nodes (7): Migrating AI-runtime Dashboards (window.dash / __CSV) to Prism.data, Manifest datasets[] Data Slots, Platform-side Dataset SQL with {{param}} placeholders, Prism.data(key, params), Prism.query(key, params), Datasets (safe params, RLS, TTL cache), User Management

### Community 22 - "Builder Workflow & Checklist"
Cohesion: 0.36
Nodes (8): Data Rules (no fetch, Prism.data only, manifest declared), Ready-made AI Assistant Prompt for Prism Dashboards, Pre-Upload Checklist, Base Dashboard Template, Dashboard Workflow (build, mock test, upload, bind, publish, update), Prism Manifest (dashboard-platform data contract), SDK Mock Mode (manifest samples, PRISM_MOCK), UI Done Checklist

### Community 23 - "MCP Server Config"
Cohesion: 0.50
Nodes (3): graphify-mcp, graphify, vibefarsi

### Community 24 - "Prism Logo"
Cohesion: 0.67
Nodes (3): Dark Rounded Square Background (#141416), Prism Favicon (triangular prism logo), Amber Outlined Triangle Mark (#f5a524) with Vertical Center Line

### Community 25 - "date-picker.tsx"
Cohesion: 0.17
Nodes (17): DatePicker(), DatePickerProps, DateRangePicker(), DropdownMenuProps, MenuItem, MultiSelect(), commit(), onKeyDown() (+9 more)

### Community 26 - "Button"
Cohesion: 0.22
Nodes (30): ErrorBox(), PageHeader(), SectionCard(), Button(), EmptyState(), EmptyStateProps, Field(), Input() (+22 more)

### Community 27 - "Connections.tsx"
Cohesion: 0.14
Nodes (33): KeyValueEditor(), Notifications(), AlertDialog(), Column, Dialog(), Textarea(), api(), ApiError (+25 more)

### Community 28 - "badRequest"
Cohesion: 0.10
Nodes (28): assertReadOnlySql(), assertSafeMongo(), MONGO_FORBIDDEN, stripSql(), forwardErrors, open(), SSH_FIELDS, tunnels (+20 more)

### Community 29 - "run"
Cohesion: 0.13
Nodes (26): express, ALL_PERMISSIONS, DEFAULT_ROLES, PERMISSION_GROUPS, eventWriter(), startRun(), startScheduler(), audit() (+18 more)

### Community 30 - "PipelineEdit.tsx"
Cohesion: 0.12
Nodes (24): CodeArea(), Checkbox(), CheckboxGroup(), CheckboxGroupProps, CheckboxProps, Select(), Switch(), SwitchProps (+16 more)

### Community 31 - "DashboardManage.tsx"
Cohesion: 0.24
Nodes (22): react-router-dom, Badge(), Ctx, Tabs(), TabsContent(), TabsCtx, TabsList(), TabsProps (+14 more)

### Community 32 - "jalali-inputs.tsx"
Cohesion: 0.13
Nodes (22): ago(), buildJalaliSchedule(), describeJalaliSchedule(), fromIsoDate(), IsoDatePicker(), IsoDateRangePicker(), JALALI_RULES, JalaliPeriodInput() (+14 more)

### Community 33 - "postgres.js"
Cohesion: 0.13
Nodes (15): pg@^8.23.1, pg, chQuery(), clickhouseConnector, base, clientConfig(), cockroach, fields (+7 more)

### Community 34 - "Roles.tsx"
Cohesion: 0.16
Nodes (13): Variant, variants, AUDIT_LABELS, PERMISSION_GROUP_LABELS, PERMISSION_LABELS, RUN_STATUS, SCHEDULE_PRESETS, STEP_LABELS (+5 more)

### Community 35 - "date-range-picker.tsx"
Cohesion: 0.24
Nodes (13): ago(), DateRangePickerProps, day(), defaultRangePresets, EMPTY, formatJalaliRange(), ordered(), RangeCalendar() (+5 more)

### Community 36 - "service.js"
Cohesion: 0.22
Nodes (12): applyRls(), bump(), cache, coerce(), datasetStats, executeDataset(), inflight, PERIOD_PARTS (+4 more)

### Community 37 - "chart.tsx"
Cohesion: 0.23
Nodes (12): ChartProps, compactFa(), jalaliDayLabels(), jalaliWeekLabels(), LineChart(), Point, Sparkline(), ticks() (+4 more)

### Community 38 - "calendar.tsx"
Cohesion: 0.26
Nodes (10): monthRange(), quarterRange(), Calendar(), pick(), CalendarProps, sameDay(), JALALI_MONTHS, JALALI_WEEKDAYS_SHORT (+2 more)

### Community 39 - "layout.tsx"
Cohesion: 0.30
Nodes (10): AppLayout(), Brand(), NAV, Nav(), NavItem, DropdownMenu(), Sidebar(), SidebarGroup() (+2 more)

### Community 40 - "mysql.js"
Cohesion: 0.22
Nodes (9): mysql2@^3.24.6, mysql2, base, connConfig(), fields, getPool(), mariadb, mysqlConnector (+1 more)

### Community 41 - "api.test.js"
Cohesion: 0.36
Nodes (4): adminClient(), client(), dir, makeUser()

### Community 42 - "dashboard-stats.tsx"
Cohesion: 0.43
Nodes (5): DashboardStat, DashboardStats(), Stat(), StatProps, faPercent()

### Community 43 - "mssql.js"
Cohesion: 0.33
Nodes (4): mssql@^12.8.1, mssql, mssqlConnector, pools

### Community 44 - "oracle.js"
Cohesion: 0.33
Nodes (4): oracledb@^26.0.0, oracledb, oracleConnector, pools

### Community 45 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, build, dev:server, dev:web, start, test

## Knowledge Gaps
- **23 isolated node(s):** `graphify-mcp`, `Prism React Panel HTML Entry (graphite theme, RTL)`, `Limited Palette, One Accent per Section from Tokens`, `DevPanel (non-production only)`, `Single Icon Set (lucide-react) with Matched Stroke` (+18 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 283 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `cn` to `jalali-inputs.tsx`, `App Shell & UI Primitives`, `Roles.tsx`, `date-range-picker.tsx`, `chart.tsx`, `calendar.tsx`, `layout.tsx`, `Web Build Toolchain`, `date-picker.tsx`, `Button`, `Connections.tsx`, `PipelineEdit.tsx`, `DashboardManage.tsx`?**
  _High betweenness centrality (0.186) - this node is a cross-community bridge._
- **What connects `graphify-mcp`, `Prism React Panel HTML Entry (graphite theme, RTL)`, `Limited Palette, One Accent per Section from Tokens` to the rest of the system?**
  _23 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `cn` be split into smaller, more focused modules?**
  _Cohesion score 0.07062146892655367 - nodes in this community are weakly interconnected._
- **Why does `lucide-react` connect `cn` to `App Shell & UI Primitives`, `Roles.tsx`, `date-range-picker.tsx`, `calendar.tsx`, `layout.tsx`, `dashboard-stats.tsx`, `Web Build Toolchain`, `date-picker.tsx`, `Button`, `Connections.tsx`, `PipelineEdit.tsx`, `DashboardManage.tsx`?**
  _High betweenness centrality (0.121) - this node is a cross-community bridge._
- **Should `App Shell & UI Primitives` be split into smaller, more focused modules?**
  _Cohesion score 0.1397459165154265 - nodes in this community are weakly interconnected._
- **Should `Config, Seed & Hosting` be split into smaller, more focused modules?**
  _Cohesion score 0.07926829268292683 - nodes in this community are weakly interconnected._
- **Should `Server Dependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.06923076923076923 - nodes in this community are weakly interconnected._