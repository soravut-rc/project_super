# Timeline (Pro) UX/UI Polish

## 1. Full-width layout (Pro tab only)

`src/routes/_app.projects.$id.tsx` wraps the whole page in `max-w-7xl mx-auto px-6 py-10`, which caps the Gantt at ~1280px on ultra-wide screens. Other tabs (Kanban, Risks, Costs) actually benefit from that constraint, so we won't remove it globally.

Approach:
- Keep the page wrapper as-is for header + other tabs.
- Make the `gantt-pro` `TabsContent` break out of the wrapper: render it inside a full-bleed container (`w-screen relative left-1/2 right-1/2 -mx-[50vw]` pattern, or move the wrapper to apply only to non-pro tabs).
- Inside `GanttPro.tsx`, set the chart container to `w-full` and let `gantt-task-react` size to it. Recompute `columnWidth` based on available width so bars expand.

## 2. Click-to-edit a task bar

`GanttPro` currently has `onDoubleClick` that just toasts the title. The Kanban already opens `TaskDetailDialog` via `setSelectedTaskId` on the parent route.

Approach:
- Lift task-selection state to the parent route, OR pass an `onTaskClick(id)` callback into `GanttPro`.
- Wire `gantt-task-react`'s `onDoubleClick` (and `onClick`/`onSelect`) to call `onTaskClick(task.id)`.
- The existing `TaskDetailDialog` in `_app.projects.$id.tsx` then opens with the clicked task — same modal the Kanban uses, no duplication.
- Skip opening the modal for parent rows (already disabled for date drag) — or allow it but keep the date fields locked via the existing `lockDates` logic.

## 3. Vertical drag-to-reorder in the left WBS pane

`gantt-task-react` does NOT expose a built-in row-reorder API. To deliver this without forking the library:
- Render our own compact WBS list to the left of the Gantt (a thin `dnd-kit` sortable list mirroring the task order shown in the chart), and let `gantt-task-react` keep its own list cell hidden (`listCellWidth=""`).
- On drop, recompute `sort_order` for the affected sibling group (respecting `parent_task_id`: a child can only be reordered among its siblings; top-level tasks reorder among other top-level tasks) and `UPDATE tasks SET sort_order = ...` in a single batched call.
- Invalidate `["gantt-pro-tasks", projectId]` so the chart re-renders in the new order.
- Use the existing `sort_order` column (already ordered by it in the query).

Trade-off: we lose the library's built-in left table, but gain real drag-to-reorder and a cleaner visual. If you'd rather keep the library's left table and skip reorder, say so and I'll drop step 3.

## Files to touch

- `src/routes/_app.projects.$id.tsx` — full-bleed wrapper for `gantt-pro` tab, pass `onTaskClick` to `GanttPro`, reuse existing `TaskDetailDialog`.
- `src/components/gantt/GanttPro.tsx` — `w-full` container, dynamic `columnWidth`, hide library list cell, add `dnd-kit` sortable WBS pane, wire click → `onTaskClick`, add reorder mutation.
- (deps) `bun add @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities` if not already present.

## Out of scope

- No DB schema changes (`sort_order` already exists).
- No changes to Legacy Timeline, Kanban, or other tabs.
- No changes to parent-date roll-up logic.
