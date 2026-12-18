# Activity Dashboard (Phases 1, 2, 2.1 & 3) — Changes & Features Summary

This document summarizes everything implemented across **Phase 1** (Live Activity at `#/dashboard/live`), **Phase 2 & 2.1** (Activity Reports at `#/dashboard/reports` + backend `/dashboard/report`), and **Phase 3** (Peak Hours at `#/dashboard/peak-hours` + backend `/dashboard/peak-hours`).

---

## 1. Dependencies Added (`package.json`)

- `ag-grid-react` (`37.0.0`) & `ag-grid-community` (`37.0.0`) — data tables (`Users`, `Sessions`, `Activity Reports`, `Top Slots`)
- `recharts` (`3.11.3`) — donut, bar, stacked bar, line, and area charts
- `@tanstack/react-query` (`5.108.8`) — polling (Phase 1) and cached on-demand queries (Phases 2 & 3)

---

## 2. Phase 1 — Live Activity (`#/dashboard/live`)

### API, Constants, Utilities & Hooks
- `src/api/dashboard.js` — `fetchSessions()` calling `API_ENDPOINTS.GET_DOCS` (`getdocs`) via `apiService` (`tbl: 'linksharing'`, `find: { docstatus: '1', session_end_time: '0' }`, `sort: { time_c: -1 }`, `length: 5000`), with `normalizeResponse()`.
- `src/constants/status.js` — `DOC_STATUS_MAP`, `REQUEST_STATUS_MAP`, `SESSION_STATES`, `SESSION_STATE_RANK`, `SESSION_STATE_META`, and `REPORT_CHART_PALETTE` / `REPORT_CHART_PALETTE_DARK`.
- `src/utils/safe.js` — `safeGet` and `cleanField` (no `?.` or `??`).
- `src/utils/time.js` — `parseIsoOrNull` (ISO, epoch millis, numeric strings, `$date`/`$numberLong`, `"0"` sentinels), `formatRelativeTime`, `formatTimestamp`, `formatClockTime`.
- `src/utils/classify.js` — `isOpenSessionRecord`, `getActivityDate`, `classifyIdleMinutes`, `classifySessionRecord`, `aggregateUsers`, `extractFilterOptions`, `filterOpenRecords`, `classifySessions` (with fallback to non-ISO timestamp fields).
- `src/hooks/useLiveSessions.js` — React Query polling (`Off` / `10s` / `30s` / `60s`), `keepPreviousData`, paused when `document.hidden`.
- `src/hooks/useDarkMode.js` — detects `.dark`, `data-bs-theme`, `data-theme`, and `prefers-color-scheme: dark`.

### UI Components
- `src/pages/dashboard/LiveDashboard.jsx` & `LiveDashboard.css`
- `src/pages/dashboard/components/`: `FilterBar.jsx`, `MultiSelectDropdown.jsx`, `KpiCard.jsx`, `LiveCharts.jsx`, `UsersGrid.jsx`, `SessionsGrid.jsx`, `StateChip.jsx`, `UserDrawer.jsx`, `gridShared.js`
- `src/pages/dashboard/data/sampleSessions.js` — 14 mixed records

---

## 3. Phase 2 & 2.1 — Activity Reports (`#/dashboard/reports` & `/dashboard/report`)

### Java/Tomcat + MongoDB Backend (`backend/`)
- `backend/src/main/java/co/researchpad/dashboard/report/ReportAuthSupport.java`
  - Shared authorization helper for `/dashboard/report` and `/dashboard/peak-hours`.
  - Validates `appkey` and `apikey` headers (`401`) and enforces admin privileges (`pos == 10`, `_workflow_role == "superadmin"`, `role == "Admin"`, `isAdmin == true`, or configured `ADMIN_USER_IDs`) (`403`).
- `backend/src/main/java/co/researchpad/dashboard/report/ReportPipelineBuilder.java`
  - Matches `session_start_time_iso` in `[from, to)` + optional `client` / `rolename`.
  - Deduplicates overlapping tabs per `(username, session_id)` (`$min` start, `$max` end), keeps `durMs > 0`, and caps session duration at `maxHoursPerSession` (default `12h`).
  - Supports `timezone` (default `"UTC"`) across all date operators and `labelStyle` (`"start"` | `"end"`, default `"start"`).
  - Adds a `totals` facet returning whole-range distinct `{ users, sessions, docs, hours }` alongside per-bucket `buckets`, `byClient`, `byRole`, and `byClientRole`.
- `backend/src/main/java/co/researchpad/dashboard/report/DashboardReportService.java` & `DashboardReportServlet.java`
  - Parses `period`, `from`, `to`, `client`, `rolename`, `fyStartMonth`, `timezone`, `maxHoursPerSession`, and `labelStyle`.
- `backend/mongodb/indexes.js` & `backend/README.md`
  - Compound index `{ session_start_time_iso: 1, client: 1, rolename: 1 }` and nightly rollup scaling notes.

### Frontend
- `src/api/reports.js` (`fetchActivityReport`, `normalizeReportResponse` with `totals`) & `src/hooks/useReport.js` (`staleTime: 5m`, `keepPreviousData`, no polling).
- `src/utils/time.js` — `formatHours` (e.g. `1,234.5 h`), `formatInteger`, `formatPercentChange`, `getFiscalPeriodLabel` (with `labelStyle`), `getDateRangePreset`.
- `src/utils/reportShape.js` — `computeReportKpis` (reads whole-range `totals`, falls back to bucket sums with `isApproximateTotals: true` if `totals` is absent, computes `% change vs previous` from `buckets`), `buildHoursByPeriodSeries`, `buildStackedSeries`, `buildClientRoleMatrix`, `buildReportGridRows` (pinned `Total` row), `buildReportCsv`.
- `src/pages/dashboard/ReportsDashboard.jsx` & `ReportsDashboard.css`
- `src/pages/dashboard/components/reports/`: `ReportFilterBar.jsx` (period toggle, presets, client/role multi-selects, fiscal start month, `FY Label` start/end, Apply, CSV export), `ReportCharts.jsx`, `ClientRoleHeatmap.jsx`, `ReportGrid.jsx` (`View by`: Client / Role / Client+Role).
- `src/pages/dashboard/data/sampleReport.js` — 2 quarters, 2 clients, 3 roles + `totals`.

---

## 4. Phase 3 — Peak Hours (`#/dashboard/peak-hours` & `/dashboard/peak-hours`)

### Java/Tomcat + MongoDB Backend (`backend/`)
- `backend/src/main/java/co/researchpad/dashboard/report/PeakHoursPipelineBuilder.java`
  - Matches `session_start_time_iso` in `[from, to)` + optional `client` / `rolename`, collapses tabs per `(username, session_id)`, caps duration at `maxHoursPerSession`, splits intervals into hourly slices in `timezone` via `$dateTrunc` + `$range` (`<= 13` slices at default 12h cap), and aggregates `(date, weekday, hour)` -> `(weekday, hour)`.
- `backend/src/main/java/co/researchpad/dashboard/report/PeakHoursService.java` & `PeakHoursServlet.java`
  - Computes `dayCounts` (`1..7`) in `timezone` so `avgUsers` and `avgSessions` divide by total calendar weekdays in `[from, to)`, omits zero-activity cells from `cells`, and returns `byHour`, `byWeekday`, `topSlots`, and `quietSlots`. Admin-only via `ReportAuthSupport`.

### Frontend
- `src/api/peakHours.js` (`fetchPeakHours`, `normalizePeakResponse`) & `src/hooks/usePeakHours.js` (`staleTime: 5m`, `keepPreviousData`, no polling).
- `src/utils/peakShape.js` — `fillHeatmapGrid` (7×24 zero-filled grid, relative scale, top-3 flags), `computePeakKpis`, `buildTopSlots`, `buildHourProfileSeries`, `buildWeekdaySeries`, `buildPeakCsv`, and `sliceSessionIntoHours`.
- `src/pages/dashboard/PeakHoursDashboard.jsx` & `PeakHoursDashboard.css`
- `src/pages/dashboard/components/peak/`:
  - `PeakFilterBar.jsx` — presets (`Last 7 days`, `Last 30 days`, `Last 90 days`, `Last 12 months`, `Custom`), client/role multi-selects, timezone select (browser default via `Intl`, `UTC`, common IANAs + custom free-text IANA), metric toggle (`Avg users` / `Peak users` / `Active hours`), Apply, CSV export.
  - `PeakHeatmap.jsx` — accessible 7×24 CSS grid (`Mon`–`Sun` × `00`–`23`), min–max legend, dark mode support, hover/focus tooltip & cell inspector, `Show numbers` toggle, top-3 outline, horizontal scroll container, and notes strip.
  - `HourProfileChart.jsx` (Recharts area chart) & `WeekdayChart.jsx` (Recharts bar chart).
  - `PeakSlotsGrid.jsx` — AG-Grid Top Slots table with quick filter, CSV export, `localStorage` column state, and row-click highlighting in `PeakHeatmap`.
- `src/pages/dashboard/data/samplePeak.js` — 2 clients, visible office-hours peak, quiet weekend.

---

## 5. Routing, Auth, Shell & Build Fixes

- **Admin-only routes & menus**: Added `'view_reports'` to `ADMIN_PERMISSIONS` in `src/pages/dashboard/utils/menuPermissions.js`, gated `Activity Reports` (`/dashboard/reports`) and `Peak Hours` (`/dashboard/peak-hours`) in `dashboardMenuConfig.jsx`, and wrapped both routes in `<ProtectedRoute requireAdmin>` in `DashboardShell.jsx`.
- **Auth & Hash Routing**: Updated `ProtectedRoute.jsx` & `Login.jsx` to preserve and return to `state.from`; updated `AuthProvider.jsx` to accept `_id` / `userid`; updated `main.js`, `mountReactApp.jsx`, `ReactApp.jsx`, and `useSidebarNavigation.js` so dashboard/sidebar routes stay mounted without kicking users to `/login`.
- **Static Header**: Moved `DashboardShellHeader` (user pill + `Log out`) into `.dashboard-header` (`margin-left: auto`) with dark-mode support in `DashboardLayout.css`.
- **Vite Build Fixes**: Fixed `curElm` `const` reassignment in `src/pages/editor/modules/_wip/apply_style/index.js` and `shared/**/context.js` comment termination in `src/pages/editor/modules/shared/index.js`.

---

## 6. Verification Summary

- **No `?.` or `??`**: Verified via `rg -n "\?\.|\?\?"` across all Phase 1–3 JS/JSX files.
- **Vitest Unit Tests** (`classify.test.js`, `liveDashboard.test.js`, `reportShape.test.js`, `peakShape.test.js`, `resolveAuthRedirect.test.js`): **5 files passed, 29 tests passed**.
- **Playwright E2E** (`login-dashboard.spec.js`, `live-dashboard.spec.js`, `reports-dashboard.spec.js`, `peak-hours-dashboard.spec.js`): **5 tests passed**.
- **Vite Production Build** (`npm run build`): **exited with code 0** (`1062 modules transformed`, `built in 9.64s`).
