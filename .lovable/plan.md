# Unified Progress Logs + Weekly Report

The `progress_logs` table already exists with the right shape (`project_id`, `task_id?`, `risk_id?`, `issue_id?`, `log_type`, `log_date`, `content`) and a permissive RLS policy. No migration needed.

## Part 1 — Shared `ProgressLogFeed` component

New file: `src/components/progress/ProgressLogFeed.tsx`

A single reusable block used inside all three modals. Props:
- `projectId: string`
- `logType: 'Task' | 'Risk' | 'Issue'`
- `targetId: string` (the task/risk/issue id)
- `label: string` (e.g. "Progress Logs", "Mitigation Logs", "Action Logs")
- `placeholder: string`

Behavior:
- Textarea + "Post" button (disabled when empty / while posting).
- Insert into `progress_logs` with `project_id`, the matching `*_id` column, `log_type`, `log_date = today`, `content`.
- Below the input: chronological feed (newest first) filtered by the matching `*_id`, showing author-free entries as `{relative date} — {content}` in a scrollable list (max height ~240px).
- Uses React Query: `["progress-logs", logType, targetId]`. Mutation invalidates that key + the project-wide `["progress-logs", projectId]` key used by the Weekly Report.

## Part 2 — Wire feed into the 3 modals

1. **Task edit modal** — `src/routes/_app.projects.$id.tsx` (the existing in-route edit dialog). Add `<ProgressLogFeed logType="Task" …>` below the form fields, labeled "Progress Logs".
2. **Risk modal** — `src/components/risks/RiskRegister.tsx`. Add `<ProgressLogFeed logType="Risk" …>` in the edit dialog, labeled "Mitigation Logs". Only render when editing an existing risk (needs `risk.id`).
3. **Issue modal** — `src/components/issues/IssueBoard.tsx`. Same pattern, labeled "Action Logs", only when editing an existing issue.

## Part 3 — Weekly Report tab

New file: `src/components/reports/WeeklyReport.tsx`. Wired into `src/routes/_app.projects.$id.tsx` as a new tab `weekly` labeled **"Weekly Report"** (added to `TabsList` + `TabsContent`).

Features:
- Date range selector (default: last 7 days; quick presets: 7d / 14d / 30d).
- Single query: `progress_logs` for `project_id` within range, joined client-side with cached `tasks`, `project_risks`, `project_issues` to resolve titles.
- Three visually distinct sections:
  - 📋 **Tasks Updates** — grouped by task title
  - ⚠️ **Risks & Mitigation** — grouped by risk title
  - 🚩 **Issues & Resolutions** — grouped by issue title
  Each group: header with item title, then bulleted log entries (date + content).
- **Copy Report to Clipboard** button at top right. Builds plain text:
  ```
  Weekly Report — {Project Name}
  {date range}

  📋 Tasks Updates
  • {Task Title}
      - {YYYY-MM-DD} {content}

  ⚠️ Risks & Mitigation
  …

  🚩 Issues & Resolutions
  …
  ```
  Uses `navigator.clipboard.writeText` + toast confirmation.

## Files touched

- **New:** `src/components/progress/ProgressLogFeed.tsx`
- **New:** `src/components/reports/WeeklyReport.tsx`
- **Edit:** `src/routes/_app.projects.$id.tsx` (task modal feed + Weekly Report tab)
- **Edit:** `src/components/risks/RiskRegister.tsx` (mitigation feed in edit dialog)
- **Edit:** `src/components/issues/IssueBoard.tsx` (action feed in edit dialog)

No DB migration, no new dependencies — all UI + queries against existing `progress_logs`.
