
## Resource Management & Cost Integration

### PART 1 — Resources Tab (`src/components/resources/ResourcePool.tsx` + tab wiring)

New tab "Resources" in `src/routes/_app.projects.$id.tsx` (alongside Kanban/Timeline/Costs).

`ResourcePool({ projectId })`:
- Query `project_resources` for the project (key `["project-resources", projectId]`).
- Aggregate query: sum `allocated_mandays` from `task_resources` joined to project's tasks (key `["project-mandays", projectId]`) via `.select("allocated_mandays, tasks!inner(project_id)")`.
- Two summary cards at the top:
  - **Total Team Members** — `resources.length`
  - **Total Project Man-days** — sum across all task allocations
- Table with columns: Name | Role | Rate/Day | Actions (edit, delete).
- "Add Member" dialog with fields: Name (text), Role (Select: Project Manager / Lead Engineer / Engineer / Worker), Rate per Day (number, currency hint).
- Edit dialog reuses same form. Delete with confirm (cascade removes task_resources via FK).
- All mutations optimistic + invalidate `["project-resources", projectId]` and `["task-resources", *]`.

### PART 2 — Task Assignment inside Task Modal

The existing `TaskDetailDialog` lives in `src/routes/_app.projects.$id.tsx`. Add a new section "Assigned Resources & Man-days" near the bottom.

New component `src/components/resources/TaskResourceSection.tsx` (`{ taskId, projectId }`):
- Queries:
  - `project_resources` for the project (cached, shared key).
  - `task_resources` for this task with embedded resource: `.select("id, allocated_mandays, total_cost, resource:project_resources(id, name, role, rate_per_day)").eq("task_id", taskId)`.
- Assign row: Resource Select (filters out already-assigned) + Man-days numeric input + "Assign" button.
  - On Assign → insert into `task_resources` with `allocated_mandays` and `total_cost = mandays * rate_per_day` (computed client-side; column is plain numeric, not generated).
- List rows: Name · Role · `<input type="number">` for man-days (inline edit on blur → update mandays & total_cost) · computed cost · Trash icon.
- Footer: "Total Labor Cost for this task: $X".
- Mutations invalidate `["task-resources", taskId]`, `["project-mandays", projectId]`, and `["project-labor-total", projectId]`.

### PART 3 — Cost Sheet Labor Integration

Extend `src/components/costs/CostSheet.tsx`:
- New query `["project-labor-total", projectId]`: sum `total_cost` from `task_resources` joined `tasks!inner(project_id eq projectId)`.
- Add a prominent **"Total Labor Cost (from Resource Allocations)"** summary card above the cost table, showing the rolled-up figure with a hint "Auto-computed from Resources tab — not editable here. Add a Labor category row below to track against budget."
- Non-invasive: do NOT auto-insert rows into `project_costs` (avoids duplication / sync drift). The card makes the labor reality visible next to the planned cost categories.

### Files

**Create**
- `src/components/resources/ResourcePool.tsx`
- `src/components/resources/TaskResourceSection.tsx`

**Modify**
- `src/routes/_app.projects.$id.tsx` — add "Resources" `TabsTrigger`/`TabsContent`; mount `<TaskResourceSection>` inside `TaskDetailDialog` body.
- `src/components/costs/CostSheet.tsx` — add labor-total summary card.

### Out of scope
No schema changes (tables already exist). No edits to Kanban/Gantt/Timeline beyond opening existing modal. No automatic mirror rows in `project_costs`.
