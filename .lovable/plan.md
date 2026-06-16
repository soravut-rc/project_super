## Goal
Make the Cost Sheet's CBS table the single source of truth for project actuals — including labor rolled up from `task_resources` — and standardize the whole app on THB (฿).

## 1. Cost Sheet: inject labor into the CBS (`src/components/costs/CostSheet.tsx`)

- **Remove** the floating `<LaborTotalCard />` rendered at the top of the page.
- **Add** a new query `["project-labor-total", projectId]` that sums `total_cost` from `task_resources` joined to `tasks!inner(project_id)`. (The component is already importing this concept from the deleted card.)
- **Synthesize** a virtual, locked parent row called **"Auto-Calculated Labor (From Tasks)"** that is prepended to the `parents` array used for rendering:
  - `id: "__virtual_labor__"`, `category: "Labor"`, no `parent_id`.
  - `actual_cost` = sum from the labor query (read-only, recomputed live).
  - `estimate_cost` = persisted budget — stored in a tiny new table `project_labor_budget(project_id PK, estimate_cost numeric, updated_at)` with RLS mirroring `project_costs` policies. Migration is part of this plan.
  - `is_unplanned: false`, `remarks: "Auto-rolled up from Resource allocations on tasks."`
- **Render rules for the virtual row**:
  - No expand chevron, no Add-sub-item button, no Delete button.
  - The Estimate cell becomes an inline editable number input (debounced upsert into `project_labor_budget`) — Edit pencil opens the same dialog reused for parents, but with category locked to Labor and description locked.
  - Actual cell shows the live sum (read-only), with a tiny "from Tasks" hint.
  - Variance = `estimate - actual` using the same red/muted styling.
- **Aggregation**: When computing the grand total at the bottom (added in this task), the virtual row participates exactly like any other parent so `Σ Actual` includes the $4,250 labor.

## 2. Grand Total footer

Add a `<TableFooter>` to the CBS table summing across **all parents incl. the virtual labor row**:

```
Grand Total      | Σ Estimate | Σ Actual | Σ Variance
```

Styling: bold, top border, red Variance when negative.

## 3. Currency standardization → THB (฿)

Create `src/lib/format.ts`:

```ts
export const formatCurrency = (n: number) =>
  (Number(n) || 0).toLocaleString("th-TH", { style: "currency", currency: "THB", maximumFractionDigits: 0 });
```

Replace every local `currency()` helper / inline `style: "currency", currency: "USD"` / hardcoded `$` in financial UIs with `formatCurrency` across:

- `src/components/costs/CostSheet.tsx`
- `src/components/resources/ResourcePool.tsx`
- `src/components/resources/TaskResourceSection.tsx`
- `src/routes/_app.projects.index.tsx`, `_app.projects.$id.tsx`, `_app.dashboard.tsx`
- `src/components/gantt/GanttPro.tsx`, `GanttBoard.tsx` (if any cost rendering)
- `src/components/tasks/TaskFormDialog.tsx` (if any cost rendering)

Non-financial `$` usages (e.g. selectors, template literals) are left untouched. Currency-input field hints update from `$/d` → `฿/day`.

## 4. Database migration

```sql
CREATE TABLE public.project_labor_budget (
  project_id uuid PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,
  estimate_cost numeric NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_labor_budget TO authenticated;
GRANT ALL ON public.project_labor_budget TO service_role;
ALTER TABLE public.project_labor_budget ENABLE ROW LEVEL SECURITY;
CREATE POLICY "labor budget readable by authenticated"
  ON public.project_labor_budget FOR SELECT TO authenticated USING (true);
CREATE POLICY "labor budget writable by authenticated"
  ON public.project_labor_budget FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE TRIGGER touch_project_labor_budget
  BEFORE UPDATE ON public.project_labor_budget
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
```

(Matches the open policy style used by the existing `project_costs` table.)

## Out of scope
- No automatic mirror rows in `project_costs` (avoids drift).
- No edits to Kanban / Gantt / Resources behavior beyond currency symbol.
- No changes to RLS on existing tables.

## Files
**Create**: `src/lib/format.ts`, migration for `project_labor_budget`.
**Modify**: `src/components/costs/CostSheet.tsx` (remove card, add virtual labor row + grand total footer + labor budget upsert), plus the currency-using files listed above.
**Delete**: `LaborTotalCard` component definition inside `CostSheet.tsx`.