import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CRM_PRESALE_MOCK, type CrmPresalePayload } from "./crm-sync.mock";

// Fetches the CRM Presale payload. Swap this stub for a real HTTP call
// (process.env.CRM_API_URL + auth header) when the CRM is ready — the
// payload shape stays the same.
async function fetchCrmPresalePayload(
  _projectId: string,
): Promise<CrmPresalePayload> {
  return CRM_PRESALE_MOCK;
}

export const syncBudgetFromCrm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ projectId: z.string().uuid() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { projectId } = data;

    // Guard against double-init
    const { count, error: countErr } = await supabase
      .from("project_costs")
      .select("id", { count: "exact", head: true })
      .eq("project_id", projectId);
    if (countErr) throw new Error(countErr.message);
    if ((count ?? 0) > 0) {
      throw new Error(
        "Budget already initialized — clear existing cost rows first.",
      );
    }

    const payload = await fetchCrmPresalePayload(projectId);
    let inserted = 0;

    for (const parent of payload) {
      const parentEstimate = parent.children.reduce(
        (s, c) => s + (Number(c.estimate_cost) || 0),
        0,
      );

      const { data: parentRow, error: pErr } = await supabase
        .from("project_costs")
        .insert({
          project_id: projectId,
          parent_id: null,
          category: parent.category,
          item_description: parent.item_description,
          estimate_cost: parentEstimate,
          actual_cost: 0,
          is_unplanned: false,
          remarks: "Imported from CRM Presale",
        })
        .select("id")
        .single();
      if (pErr) throw new Error(pErr.message);
      inserted += 1;

      if (parent.children.length > 0) {
        const { error: cErr } = await supabase.from("project_costs").insert(
          parent.children.map((c) => ({
            project_id: projectId,
            parent_id: parentRow!.id,
            category: parent.category,
            item_description: c.item_description,
            estimate_cost: c.estimate_cost,
            actual_cost: 0,
            is_unplanned: false,
            remarks: "Imported from CRM Presale",
          })),
        );
        if (cErr) throw new Error(cErr.message);
        inserted += parent.children.length;
      }
    }

    return { inserted };
  });
