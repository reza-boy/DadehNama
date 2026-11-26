# Graph Report - prism  (2026-11-26)

## Corpus Check
- 110 files · ~77,912 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 5 file(s) not represented in the graph (top: (none) 3, .example 1, .css 1)

## Summary
- 908 nodes · 3368 edges · 26 communities (25 shown, 1 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 27 edges (avg confidence: 0.87)
- Token cost: 182,235 input · 0 output

## Graph Freshness
- Built from commit: `3292a894`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Panel Pages & Shared UI
- App Shell & UI Primitives
- Config, Seed & Hosting
- Database Connector Drivers
- Server Dependencies
- dashboards.js
- Charts, Jalali & Formatting
- Docker Compose Services
- ETL Runner & SQL Writer
- Auth Sessions & Permissions
- etl.js
- Web Build Toolchain
- Formula Engine & Tests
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
- layout.tsx

## God Nodes (most connected - your core abstractions)
1. `cn()` - 97 edges
2. `fa()` - 67 edges
3. `badRequest()` - 63 edges
4. `Button()` - 61 edges
5. `ErrorBox()` - 51 edges
6. `get()` - 51 edges
7. `one()` - 46 edges
8. `react` - 43 edges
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

## Communities (26 total, 1 thin omitted)

### Community 0 - "Panel Pages & Shared UI"
Cohesion: 0.06
Nodes (149): lucide-react, react, react-router-dom, AccessEditor(), AccessEntry, CodeArea(), ErrorBox(), KeyValueEditor() (+141 more)

### Community 1 - "App Shell & UI Primitives"
Cohesion: 0.07
Nodes (73): ResultTable(), DashboardStat, DashboardStats(), Card(), CardContent(), CardDescription(), CardHeader(), CardTitle() (+65 more)

### Community 2 - "Config, Seed & Hosting"
Cohesion: 0.07
Nodes (39): jsonwebtoken, DEFAULT_ROLES, config, dataDir, root, HOST_SECRET, HOSTED_CSP, hostedHandler() (+31 more)

### Community 3 - "Database Connector Drivers"
Cohesion: 0.06
Nodes (47): chQuery(), clickhouseConnector, clients, flatten(), mongoConnector, plain(), mssqlConnector, pools (+39 more)

### Community 4 - "Server Dependencies"
Cohesion: 0.05
Nodes (51): dependencies, bcryptjs@^3.0.3, compression@^1.8.2, cookie-parser@^1.4.7, csv-parse@^7.0.3, echarts@^5.6.0, exceljs@^4.4.0, express@^5.3.0 (+43 more)

### Community 5 - "dashboards.js"
Cohesion: 0.11
Nodes (35): multer, accessEntries(), nextRunAt(), checkConnection(), lastHealth(), startHealthChecks(), notFound(), parseJSON() (+27 more)

### Community 6 - "Charts, Jalali & Formatting"
Cohesion: 0.14
Nodes (27): ChartProps, jalaliDayLabels(), jalaliWeekLabels(), Point, Sparkline(), BREAKS, d2g(), d2j() (+19 more)

### Community 7 - "Docker Compose Services"
Cohesion: 0.05
Nodes (42): path, required, MYSQL_DATABASE, MYSQL_PASSWORD, MYSQL_ROOT_PASSWORD, MYSQL_USER, POSTGRES_DB, POSTGRES_PASSWORD (+34 more)

### Community 8 - "ETL Runner & SQL Writer"
Cohesion: 0.14
Nodes (23): ETL_MAX_ROWS, colNames(), describeSource(), describeStep(), eventWriter(), execute(), helpers(), isValidCron() (+15 more)

### Community 9 - "Auth Sessions & Permissions"
Cohesion: 0.09
Nodes (44): express, ALL_PERMISSIONS, PERMISSION_GROUPS, authenticate(), clearSession(), COOKIE, CSRF_HEADER, hashPassword() (+36 more)

### Community 10 - "etl.js"
Cohesion: 0.19
Nodes (22): accessLevel(), RANK, setAccessEntries(), can(), requireAnyPerm(), requirePerm(), describeConnectors(), loadConnection() (+14 more)

### Community 11 - "Web Build Toolchain"
Cohesion: 0.09
Nodes (27): marked, react-dom, tailwindcss, @tailwindcss/vite, vite, @vitejs/plugin-react, dependencies, @fontsource/vazirmatn@^5.3.0 (+19 more)

### Community 12 - "Formula Engine & Tests"
Cohesion: 0.09
Nodes (30): assertReadOnlySql(), assertSafeMongo(), MONGO_FORBIDDEN, stripSql(), compile(), evaluate(), FUNCS, FUNCTION_NAMES (+22 more)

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
Cohesion: 0.11
Nodes (38): connectionSchema(), CONNECTORS, connStats, contextFor(), disposeConnection(), getConnectionStats(), getConnector(), LIMIT_FIELDS (+30 more)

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

### Community 25 - "layout.tsx"
Cohesion: 0.12
Nodes (27): AppLayout(), Brand(), NAV, Nav(), NavItem, Notifications(), DropdownMenu(), DropdownMenuProps (+19 more)

## Knowledge Gaps
- **23 isolated node(s):** `graphify-mcp`, `Prism React Panel HTML Entry (graphite theme, RTL)`, `Limited Palette, One Accent per Section from Tokens`, `DevPanel (non-production only)`, `Single Icon Set (lucide-react) with Matched Stroke` (+18 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 268 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `Panel Pages & Shared UI` to `layout.tsx`, `Web Build Toolchain`, `App Shell & UI Primitives`, `Charts, Jalali & Formatting`?**
  _High betweenness centrality (0.171) - this node is a cross-community bridge._
- **What connects `graphify-mcp`, `Prism React Panel HTML Entry (graphite theme, RTL)`, `Limited Palette, One Accent per Section from Tokens` to the rest of the system?**
  _23 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Panel Pages & Shared UI` be split into smaller, more focused modules?**
  _Cohesion score 0.06296032311712996 - nodes in this community are weakly interconnected._
- **Should `App Shell & UI Primitives` be split into smaller, more focused modules?**
  _Cohesion score 0.07106227106227106 - nodes in this community are weakly interconnected._
- **Should `Config, Seed & Hosting` be split into smaller, more focused modules?**
  _Cohesion score 0.0700354609929078 - nodes in this community are weakly interconnected._
- **Should `Database Connector Drivers` be split into smaller, more focused modules?**
  _Cohesion score 0.05605499735589635 - nodes in this community are weakly interconnected._
- **Should `Server Dependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.05128205128205128 - nodes in this community are weakly interconnected._