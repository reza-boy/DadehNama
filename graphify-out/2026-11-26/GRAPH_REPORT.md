# Graph Report - prism  (2026-11-26)

## Corpus Check
- 108 files · ~65,402 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 5 file(s) not represented in the graph (top: (none) 3, .example 1, .css 1)

## Summary
- 843 nodes · 2944 edges · 25 communities (24 shown, 1 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 25 edges (avg confidence: 0.87)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Panel Pages & Shared UI
- App Shell & UI Primitives
- Config, Seed & Hosting
- Database Connector Drivers
- Server Dependencies
- Routes & Resource Access
- Charts, Jalali & Formatting
- Docker Compose Services
- ETL Runner & SQL Writer
- Auth Sessions & Permissions
- Query Params & ETL Steps
- Web Build Toolchain
- Formula Engine & Tests
- TypeScript Config
- UI Craft Rules
- RTL Dashboard Design
- Platform Feature Overview
- Connector Engine Core
- Sandbox & Build Standard
- SDK Lifecycle & Filters
- Data Binding & RLS
- Builder Workflow & Checklist
- MCP Server Config
- Prism Logo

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
- `Sandboxed Runtime Restrictions` --semantically_similar_to--> `Uploaded Dashboard Security Model (sandbox iframe + CSP connect-src none)`  [INFERRED] [semantically similar]
  docs/builder/guide.md → README.md
- `Prism SDK Reference` --implements--> `postMessage Bridge between Dashboard iframe and Viewer`  [INFERRED]
  docs/builder/sdk.md → README.md
- `Sample Sales Dashboard` --implements--> `SDK Lifecycle Rules (ready, onFilterChange, onRefresh, onThemeChange)`  [INFERRED]
  sdk/examples/sales-dashboard/index.html → docs/builder/ai-prompt.md
- `Sales Dashboard Manifest (kpis, monthly, by_region, by_category, by_channel, top_products, regions)` --implements--> `Prism Manifest (dashboard-platform data contract)`  [INFERRED]
  sdk/examples/sales-dashboard/index.html → docs/builder/manifest.md
- `load()` --references--> `Prism.data(key, params)`  [INFERRED]
  sdk/examples/sales-dashboard/index.html → docs/builder/sdk.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Prism SDK dashboard reload lifecycle** — docs_builder_sdk_prism_ready, docs_builder_sdk_prism_onfilterchange, docs_builder_sdk_prism_onrefresh, docs_builder_sdk_prism_onthemechange, sdk_examples_sales_dashboard_index_load [INFERRED 0.85]
- **Manifest slot to platform dataset binding flow** — docs_builder_manifest_prism_manifest, docs_builder_manifest_datasets_slot, docs_builder_manifest_platform_dataset_sql, docs_builder_sdk_prism_data, readme_row_level_security [INFERRED 0.85]
- **Dashboard isolation security model** — readme_sandbox_security_model, readme_postmessage_bridge, docs_builder_guide_sandbox_runtime, docs_builder_ai_prompt_sandbox_limits [INFERRED 0.85]

## Communities (25 total, 1 thin omitted)

### Community 0 - "Panel Pages & Shared UI"
Cohesion: 0.07
Nodes (143): lucide-react, react, react-router-dom, AccessEditor(), AccessEntry, CodeArea(), ErrorBox(), KeyValueEditor() (+135 more)

### Community 1 - "App Shell & UI Primitives"
Cohesion: 0.06
Nodes (66): ResultTable(), AppLayout(), Brand(), NAV, Nav(), NavItem, Notifications(), DashboardStat (+58 more)

### Community 2 - "Config, Seed & Hosting"
Cohesion: 0.07
Nodes (43): hashPassword(), config, dataDir, root, allowedRoots(), open(), resolveSqlitePath(), SPECIAL (+35 more)

### Community 3 - "Database Connector Drivers"
Cohesion: 0.06
Nodes (42): chQuery(), clickhouseConnector, CONNECTORS, describeConnectors(), disposeConnection(), mongoConnector, mssqlConnector, pools (+34 more)

### Community 4 - "Server Dependencies"
Cohesion: 0.05
Nodes (51): dependencies, bcryptjs@^3.0.3, compression@^1.8.2, cookie-parser@^1.4.7, csv-parse@^7.0.3, echarts@^5.6.0, exceljs@^4.4.0, express@^5.3.0 (+43 more)

### Community 5 - "Routes & Resource Access"
Cohesion: 0.13
Nodes (41): express, accessEntries(), accessLevel(), RANK, setAccessEntries(), can(), requireAnyPerm(), requirePerm() (+33 more)

### Community 6 - "Charts, Jalali & Formatting"
Cohesion: 0.08
Nodes (42): BarChart(), ChartProps, compactFa(), jalaliDayLabels(), jalaliWeekLabels(), LineChart(), Point, Sparkline() (+34 more)

### Community 7 - "Docker Compose Services"
Cohesion: 0.05
Nodes (42): path, required, MYSQL_DATABASE, MYSQL_PASSWORD, MYSQL_ROOT_PASSWORD, MYSQL_USER, POSTGRES_DB, POSTGRES_PASSWORD (+34 more)

### Community 8 - "ETL Runner & SQL Writer"
Cohesion: 0.12
Nodes (32): loadConnection(), DIALECTS, inferColumns(), inferType(), isValidTableName(), writeRows(), invalidateDatasetCache(), ETL_MAX_ROWS (+24 more)

### Community 9 - "Auth Sessions & Permissions"
Cohesion: 0.11
Nodes (28): ALL_PERMISSIONS, DEFAULT_ROLES, PERMISSION_GROUPS, authenticate(), clearSession(), COOKIE, CSRF_HEADER, issueSession() (+20 more)

### Community 10 - "Query Params & ETL Steps"
Cohesion: 0.11
Nodes (26): clients, flatten(), plain(), extractParamNames(), parseJsonQuery(), assertReadOnlySql(), assertSafeMongo(), MONGO_FORBIDDEN (+18 more)

### Community 11 - "Web Build Toolchain"
Cohesion: 0.09
Nodes (27): marked, react-dom, tailwindcss, @tailwindcss/vite, vite, @vitejs/plugin-react, dependencies, @fontsource/vazirmatn@^5.3.0 (+19 more)

### Community 12 - "Formula Engine & Tests"
Cohesion: 0.11
Nodes (20): fflate@^0.8.3, fflate, compile(), evaluate(), FUNCS, FUNCTION_NAMES, parse(), expr() (+12 more)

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

### Community 17 - "Connector Engine Core"
Cohesion: 0.35
Nodes (12): connectionSchema(), contextFor(), getConnector(), maskConfig(), normalizeConfig(), runQuery(), testConnection(), wrapError() (+4 more)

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

## Knowledge Gaps
- **23 isolated node(s):** `graphify-mcp`, `Dashboard Hosting (upload, validation, versioning)`, `Basic ETL Pipeline (17 transform steps, cron scheduler)`, `Authentication (bcrypt, JWT httpOnly cookie, CSRF)`, `Role-Based Access Control (20 permissions, 4 default roles)` (+18 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 256 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `Panel Pages & Shared UI` to `App Shell & UI Primitives`, `Web Build Toolchain`, `Charts, Jalali & Formatting`?**
  _High betweenness centrality (0.172) - this node is a cross-community bridge._
- **What connects `graphify-mcp`, `Dashboard Hosting (upload, validation, versioning)`, `Basic ETL Pipeline (17 transform steps, cron scheduler)` to the rest of the system?**
  _23 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Panel Pages & Shared UI` be split into smaller, more focused modules?**
  _Cohesion score 0.06746753246753247 - nodes in this community are weakly interconnected._
- **Should `App Shell & UI Primitives` be split into smaller, more focused modules?**
  _Cohesion score 0.055642633228840124 - nodes in this community are weakly interconnected._
- **Should `Config, Seed & Hosting` be split into smaller, more focused modules?**
  _Cohesion score 0.06748911465892599 - nodes in this community are weakly interconnected._
- **Should `Database Connector Drivers` be split into smaller, more focused modules?**
  _Cohesion score 0.06313497822931785 - nodes in this community are weakly interconnected._
- **Should `Server Dependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.05203619909502263 - nodes in this community are weakly interconnected._