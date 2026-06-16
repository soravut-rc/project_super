## Goal
Add a new "Timeline (Pro)" tab powered by a real Gantt library, while preserving the existing custom timeline as "Timeline (Legacy)". No data or logic from the current GanttBoard is removed.

## Library choice
Use **gantt-task-react** (`gantt-task-react`):
- Pure React component, MIT licensed, ~30KB.
- Supports hierarchy (project/task), progress, FS/SS/FF/SF dependencies with arrows.
- Built-in drag-to-move, drag-to-resize, progress drag, and `onDateChange`/`onProgressChange`/`onDelete`/`onDoubleClick` events.
- Compatible with TanStack Start SSR (client-side only render via dynamic guard).
- (frappe-gantt is jQuery-flavored; dhtmlx-gantt non-Pro is GPL — both worse fits.)

Note: gantt-task-react does NOT ship a built-in "drag to connect" gesture. We'll provide dependency creation via a small "Link…" affordance in a row's context menu / right-pane button (pick predecessor → creates row in `task_dependencies`). Move/resize/progress all use library events. This will be called out in the UI as the only constraint vs. the spec.

## Changes

### 1. Tabs (`src/routes/_app.projects.$id.tsx`)
- Rename existing trigger label `Timeline` → `Timeline (Legacy)` (keep `value="gantt"` so URLs/state don't break).
- Add new trigger `Timeline (Pro)` with `value="gantt-pro"`.
- Add matching `<TabsContent value="gantt-pro">` rendering the new `<GanttPro projectId={id} />`.
- Legacy `<GanttBoard />` untouched.

### 2. New component `src/components/gantt/GanttPro.tsx`
- Own React Query keys: `["gantt-pro-tasks", projectId]` and `["gantt-pro-deps", projectId]` — fully isolated from legacy `["gantt-tasks", …]` / `["tasks", …]` caches.
- Fetch in parallel:
  - `tasks` (id, title, start_date, end_date, parent_task_id, progress, sort_order) ordered by sort_order.
  - `task_dependencies` (task_id, depends_on_task_id).
- Map to library types:
  - Each parent with children → `type: "project"`, children → `type: "task"`, `project: parent.id`.
  - `dependencies: [depends_on_task_id, …]` (FS links rendered as arrows).
  - `progress` from tasks.progress (default 0).
  - Skip rows missing `start_date`/`end_date` with a top banner ("N tasks hidden — set dates to display").
- Render `<Gantt …>` only on the client (guard with `typeof window !== "undefined"` + `useState` mount flag) to avoid SSR ReferenceErrors.
- View-mode switcher (Day/Week/Month) and "Today" scroll.

### 3. Mutations (GanttPro only, all hit Supabase directly)
- `onDateChange(task)` → update `tasks.start_date` + `end_date` for that row. Parents are read-only (DB trigger recalculates); show toast if user tries to drag a parent.
- `onProgressChange(task)` → update `tasks.progress`.
- `onDelete(task)` → confirm + delete row.
- `onDoubleClick(task)` → open existing `TaskFormDialog` in edit mode (reuses unified form, no duplication).
- Dependency creation: small "Link predecessor" button on each row → popover listing sibling tasks → insert into `task_dependencies` `{ task_id, depends_on_task_id }`. Delete arrow via right-click on row → "Remove link…" submenu listing current predecessors.
- All mutations `invalidateQueries({ queryKey: ["gantt-pro-…"] })` only — legacy cache untouched.

### 4. Install
- `bun add gantt-task-react` and import its CSS once inside `GanttPro.tsx` (`import "gantt-task-react/dist/index.css"`).

## Out of scope (called out explicitly)
- No changes to legacy `GanttBoard.tsx`, Kanban, or TaskFormDialog beyond reusing them.
- Native drag-to-connect gesture is not supported by gantt-task-react; dependency creation uses the popover flow described above. If you require true drag-to-connect, we'd need to switch to dhtmlx-gantt (license review needed) or build a custom SVG overlay — say the word and I'll revise.

## Files
- **edit**: `src/routes/_app.projects.$id.tsx` (tab rename + new tab)
- **create**: `src/components/gantt/GanttPro.tsx`
- **edit**: `package.json` (via `bun add gantt-task-react`)
