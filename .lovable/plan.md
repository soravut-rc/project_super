## Goal
Add a one-click "Sync Budget from CRM" action to the Cost Sheet that initializes the project's Estimate budget from a (mocked) CRM Presale payload, structured so the mock can later be swapped for the real CRM API without UI changes.

## 1. UI — `src/components/costs/CostSheet.tsx`

- Add a new button in the Cost Sheet header next to the existing "Add Parent" action:
  - Label: **"Sync Budget from CRM"**
  - Icon: `CloudDownload` from lucide-react
  - Variant: `outline`
- Clicking opens an `AlertDialog` with:
  - Title: *"Sync Budget from CRM"*
  - Body: *"This will initialize the project budget based on the CRM Presale data. Proceed?"*
  - Cancel + Confirm buttons. Confirm is disabled while the mutation is pending.
- On confirm, call a new TanStack server function `syncBudgetFromCrm({ projectId })` (see §2). On success: invalidate the `["project-costs", projectId]` query and toast *"Budget initialized from CRM"*. On error: toast the message.
- Button is shown for every project regardless of whether costs already exist — the server fn handles the "already initialized" case (see §2).

## 2. Server function — `src/lib/crm-sync.functions.ts` (new)

`createServerFn({ method: "POST" })` with:
- `.middleware([requireSupabaseAuth])`
- `.inputValidator(z.object({ projectId: z.string().uuid() }))`
- `.handler(...)`:
  1. Load the mock payload from `src/lib/crm-sync.mock.ts` (new — see §3). When the real CRM is ready this single import is the only swap point; the rest of the handler stays unchanged.
  2. Using the authenticated `context.supabase` (RLS as caller — only admin / pm_owner pass), guard against duplicate init: count existing rows in `project_costs` for `projectId`; if `> 0`, throw `"Budget already initialized — clear existing cost rows first."`
  3. For each parent in the payload: insert a parent row (`parent_id: null`, `estimate_cost`, `actual_cost: 0`, `is_unplanned: false`, `remarks: "Imported from CRM Presale"`), grab the new id, then bulk-insert its children with that `parent_id`.
  4. Return `{ inserted: <total rows> }`.

Architecture: the UI only knows about `syncBudgetFromCrm({ projectId })`. The payload shape, source (mock vs real CRM HTTP call), and insert strategy are all encapsulated server-side.

## 3. Mock payload — `src/lib/crm-sync.mock.ts` (new)

Typed JSON exactly matching the requested structure. Categories map to the existing `cost_category` enum (`Labor | Material | Outsource | Travel | Miscellaneous`):

- **Investment Cost (Hardware/Software)** → `Material`
  - "Leyard LUS025 - SMD LED Module" — 169000
  - "Novastar - TU15 Pro" — 21000
  - "Structure & System installation" — 10000
- **Operation Cost** → `Outsource` (closest to "Service/Other")
  - "ค่าติดตั้งและค่าใช้จ่ายบริหารงาน" — 37832
  - "ค่าขนส่งและเก็บรักษา" — 5000
  - "Overhead Cost" — 14018.40

Exported as `export const CRM_PRESALE_MOCK: CrmPresalePayload = [...]` with a `CrmPresalePayload` type, so a future real-API fetch just needs to return the same shape.

## 4. Out of scope
- No DB migration (existing `project_costs` table + RLS already cover this).
- No edge function — TanStack `createServerFn` is the modular boundary per project conventions; the mock-vs-real swap happens inside it.
- No changes to the virtual Labor row, Grand Totals, or currency formatting.
- No "force re-sync / overwrite" mode — keeping the duplicate-init guard simple.

## Files
**Create**: `src/lib/crm-sync.mock.ts`, `src/lib/crm-sync.functions.ts`
**Modify**: `src/components/costs/CostSheet.tsx` (add button + AlertDialog + mutation)
