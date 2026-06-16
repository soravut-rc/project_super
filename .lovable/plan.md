# Timeline (Pro) — Layout & WBS Polish

Four targeted changes, all in `src/components/gantt/GanttPro.tsx` plus a small CSS override block in `src/styles.css`. No data/business logic changes.

## 1. Fill-viewport height

- Wrap the chart shell in a flex column that owns a real height: `flex flex-col min-h-[calc(100vh-220px)]` (the `220px` accounts for app header + project tabs + page padding).
- The inner row (WBS + Gantt) becomes `flex-1 min-h-0 flex`, and both panes get `h-full overflow-auto` so they stretch and scroll independently — no more empty band below the chart.
- In `_app.projects.$id.tsx` the full-bleed wrapper stays, but its inner div switches to `flex flex-col` so `GanttPro` can stretch.

## 2. WBS pane: columns + indent + splitter

Restructure `WbsPane` / `WbsRow` into a 3-column grid:

```text
| ▦  Task name              | Start       | End         |
|----|--------------------- |-------------|-------------|
| ▦  ▸ Phase 1 (parent)    | 01 Jul      | 30 Jul      |
| ▦      Design mock (pl-6)| 01 Jul      | 10 Jul      |
```

- Bump `WBS_WIDTH` to `~420px` to fit three columns comfortably.
- Header row: same 3-column grid with uppercase labels.
- Row template: `grid grid-cols-[24px_1fr_92px_92px]` — drag handle, name, start, end.
- Indent children with `pl-6` (already partially there) and keep parent rows `font-semibold`.
- Format dates compactly (`d MMM`) using existing date utils / `Intl.DateTimeFormat`.
- Splitter: add `border-r-2 border-border` on the WBS container and a matching `shadow-[inset_1px_0_0_hsl(var(--border))]` on the chart side so the seam is crisp at any zoom.

## 3. Dedicated toolbar

Replace the current loose row above the chart with a full-width toolbar bar:

```text
[ Timeline ▾ ]  (left: title + optional "Add task" button)        [ Day | Week | Month ]  [ Links ]
```

- Container: `flex items-center justify-between gap-3 px-3 py-2 border rounded-t-md bg-card`.
- Left cluster: small heading "Timeline" + `Add Task` button (opens existing `TaskFormDialog` via a new `onAddTask` callback wired from the route — already used by other tabs).
- Right cluster: zoom toggle group + Links popover (existing `DependencyManager`).
- The hidden-task hint moves under the toolbar as a subtle muted line so it stops nudging the zoom controls around.
- The Gantt shell directly under the toolbar uses `rounded-b-md border border-t-0` so toolbar + chart read as one card.

## 4. Theme sync for bars

`gantt-task-react` only exposes per-task color props, not CSS vars, so:

- Pass `barBackgroundColor` / `barProgressColor` / `barBackgroundSelectedColor` / `barProgressSelectedColor` on each mapped task — parents get `--muted-foreground`-ish slate, leaf tasks get `--primary`, progress fill gets `--primary` darker / `--accent`.
- Resolve the actual color values at runtime from CSS vars via a tiny `getComputedStyle(document.documentElement).getPropertyValue('--primary')` helper so dark mode still works.
- In `src/styles.css`, add a scoped override block targeting `.gantt-pro-shell` for: header background (`bg-muted/40`), grid lines (`border-border`), and bar label text color (`fill-primary-foreground` / white on dark bars). Use class-scoped selectors so we don't touch the Legacy Gantt.
- Today-line and arrow stroke also switch to `--primary` for consistency.

## Files touched

- `src/components/gantt/GanttPro.tsx` — flex shell, toolbar, 3-column WBS grid, themed bar props, `onAddTask` prop.
- `src/routes/_app.projects.$id.tsx` — wrap pro tab in `flex flex-col` full-bleed container, pass `onAddTask` that opens the existing task dialog.
- `src/styles.css` — `.gantt-pro-shell` scoped overrides for header, grid, bar text, today line.

## Out of scope

- No changes to reorder logic, dependency logic, date roll-up, or DB schema.
- Legacy Timeline, Kanban, Risks, Costs untouched.
- No new dependencies.
