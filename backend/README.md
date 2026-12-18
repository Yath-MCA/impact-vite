# Phase 2 Report Backend Notes (`/dashboard/report`)

## 1. Index Setup
Create the compound index on `session_start_time_iso`, `client`, and `rolename` using `backend/mongodb/indexes.js`:

```js
db.getCollection("linksharing").createIndex(
  { session_start_time_iso: 1, client: 1, rolename: 1 },
  { name: "idx_linksharing_report_start_client_role", background: true }
);
```

## 2. Optional Nightly Rollup Collection (Scaling Strategy)
If multi-quarter or YTD aggregations over raw `linksharing` sessions grow slow (> 1-2s due to millions of rows or `(username, session_id)` tab deduplication), introduce a nightly scheduled job (at `01:00 UTC`) that aggregates the **previous completed UTC day** into a pre-aggregated collection `linksharing_daily_rollup`:

- **Document key**: `{ day: "2026-12-17", client, rolename }`
- **Metrics stored**:
  - `hours`, `sessions`, `docs`, plus `usernames` (`$addToSet` array or HyperLogLog/distinct count per day)
  - Index on `{ day: 1, client: 1, rolename: 1 }`
- **Query pattern**:
  - For completed past days, read from `linksharing_daily_rollup` (hundreds of docs instead of millions).
  - For today's partial day (if `to` includes today), run `ReportPipelineBuilder` on raw `linksharing` only for `[todayStart, to)` and merge in `DashboardReportService`.
  - Note: Because distinct `users` across a quarter/month is non-additive across days, store `usernames` array per `{ day, client, rolename }` (or `{ day, username, client, rolename }` daily activity facts) so the quarter/half query can still run `$addToSet: "$username"` accurately without double-counting multi-day users.

## 3. Peak Hours Endpoint (`/dashboard/peak-hours`) & Cost on Large Ranges
- **Index reuse**: `PeakHoursPipelineBuilder` filters on `session_start_time_iso` plus optional `client` and `rolename`, reusing the exact same `{ session_start_time_iso: 1, client: 1, rolename: 1 }` compound index from `backend/mongodb/indexes.js`.
- **Interval-slicing cost**: Each deduplicated `(username, session_id)` session is expanded via `$range` + `$unwind` into hourly slices (bounded to at most `maxHoursPerSession + 1` slices, i.e. `<= 13` slices per session at the default `12h` cap). Over a 30–90 day window this stays fast in memory (`allowDiskUse(true)`), whereas multi-year queries multiply row counts by up to `13x` before the two-stage `$group`. Keep the interactive range capped at **12 months** (the maximum preset in the UI), and use a nightly pre-aggregated `(date, weekday, hour)` summary collection if multi-year peak-hour queries are ever needed.

