import { Fragment, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, CloudDownload, Lock, Pencil, Plus, Trash2, Paperclip, X, Image as ImageIcon, FileText } from "lucide-react";
import { syncBudgetFromCrm } from "@/lib/crm-sync.functions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type CostCategory =
  | "Labor"
  | "Material"
  | "Outsource"
  | "Travel"
  | "Miscellaneous";

const CATEGORIES: CostCategory[] = [
  "Labor",
  "Material",
  "Outsource",
  "Travel",
  "Miscellaneous",
];

type CostRow = {
  id: string;
  project_id: string;
  parent_id: string | null;
  category: CostCategory;
  item_description: string;
  estimate_cost: number | null;
  actual_cost: number | null;
  is_unplanned: boolean | null;
  remarks: string | null;
  created_at: string | null;
  receipt_urls: string[] | null;
};

import { formatCurrency as currency } from "@/lib/format";

const VIRTUAL_LABOR_ID = "__virtual_labor__";

export function CostSheet({ projectId }: { projectId: string }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const key = ["project-costs", projectId] as const;

  const { data: rows = [], isLoading } = useQuery<CostRow[]>({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("project_costs")
        .select(
          "id, project_id, parent_id, category, item_description, estimate_cost, actual_cost, is_unplanned, remarks, created_at, receipt_urls",
        )
        .eq("project_id", projectId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as CostRow[];
    },
  });

  // Live labor actuals rolled up from task_resources
  const laborKey = ["project-labor-total", projectId] as const;
  const { data: laborActual = 0 } = useQuery<number>({
    queryKey: laborKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("task_resources")
        .select("total_cost, tasks!inner(project_id)")
        .eq("tasks.project_id", projectId);
      if (error) throw error;
      return (data ?? []).reduce(
        (s: number, r: any) => s + (Number(r.total_cost) || 0),
        0,
      );
    },
  });

  // Persisted estimate for the auto-labor row
  const laborBudgetKey = ["project-labor-budget", projectId] as const;
  const { data: laborEstimate = 0 } = useQuery<number>({
    queryKey: laborBudgetKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("project_labor_budget")
        .select("estimate_cost")
        .eq("project_id", projectId)
        .maybeSingle();
      if (error) throw error;
      return Number(data?.estimate_cost) || 0;
    },
  });

  const virtualLaborRow: CostRow = useMemo(
    () => ({
      id: VIRTUAL_LABOR_ID,
      project_id: projectId,
      parent_id: null,
      category: "Labor",
      item_description: "Auto-Calculated Labor (From Tasks)",
      estimate_cost: laborEstimate,
      actual_cost: laborActual,
      is_unplanned: false,
      remarks: "Auto-rolled up from Resource allocations on tasks.",
      created_at: null,
      receipt_urls: null,
    }),
    [projectId, laborEstimate, laborActual],
  );

  const { parents, childrenByParent } = useMemo(() => {
    const realParents = rows.filter((r) => !r.parent_id);
    const childrenByParent: Record<string, CostRow[]> = {};
    for (const r of rows) {
      if (r.parent_id) {
        (childrenByParent[r.parent_id] ??= []).push(r);
      }
    }
    return { parents: [virtualLaborRow, ...realParents], childrenByParent };
  }, [rows, virtualLaborRow]);

  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [addParentOpen, setAddParentOpen] = useState(false);
  const [addChildFor, setAddChildFor] = useState<CostRow | null>(null);
  const [editRow, setEditRow] = useState<CostRow | null>(null);
  const [deleteRow, setDeleteRow] = useState<CostRow | null>(null);
  const [crmSyncOpen, setCrmSyncOpen] = useState(false);

  const syncCrmFn = useServerFn(syncBudgetFromCrm);
  const syncCrm = useMutation({
    mutationFn: () => syncCrmFn({ data: { projectId } }),
    onSuccess: (res) => {
      toast.success(`Budget initialized from CRM (${res.inserted} rows)`);
      qc.invalidateQueries({ queryKey: key });
      setCrmSyncOpen(false);
    },
    onError: (e: any) =>
      toast.error(e?.message ?? "Failed to sync budget from CRM"),
  });

  const toggle = (id: string) =>
    setExpanded((p) => ({ ...p, [id]: !(p[id] ?? true) }));
  const isOpen = (id: string) => expanded[id] ?? true;

  // ---- Mutations (optimistic) ----
  const addParent = useMutation({
    mutationFn: async (v: {
      category: CostCategory;
      item_description: string;
      estimate_cost: number;
    }) => {
      const { error } = await supabase.from("project_costs").insert({
        project_id: projectId,
        parent_id: null,
        category: v.category,
        item_description: v.item_description,
        estimate_cost: v.estimate_cost,
        actual_cost: 0,
        is_unplanned: false,
        created_by: user?.id ?? null,
      });
      if (error) throw error;
    },
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<CostRow[]>(key);
      const optimistic: CostRow = {
        id: `tmp-${crypto.randomUUID()}`,
        project_id: projectId,
        parent_id: null,
        category: v.category,
        item_description: v.item_description,
        estimate_cost: v.estimate_cost,
        actual_cost: 0,
        is_unplanned: false,
        remarks: null,
        created_at: new Date().toISOString(),
      };
      qc.setQueryData<CostRow[]>(key, [...(prev ?? []), optimistic]);
      return { prev };
    },
    onError: (e: any, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
      toast.error(e?.message ?? "Failed to add category");
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });

  const addChild = useMutation({
    mutationFn: async (v: {
      parent: CostRow;
      item_description: string;
      actual_cost: number;
      is_unplanned: boolean;
      remarks: string | null;
      receipt_urls?: string[] | null;
    }) => {
      const { error } = await supabase.from("project_costs").insert({
        project_id: projectId,
        parent_id: v.parent.id,
        category: v.parent.category,
        item_description: v.item_description,
        estimate_cost: 0,
        actual_cost: v.actual_cost,
        is_unplanned: v.is_unplanned,
        remarks: v.remarks,
        receipt_urls: v.receipt_urls ?? null,
        created_by: user?.id ?? null,
      });
      if (error) throw error;
    },
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<CostRow[]>(key);
      const optimistic: CostRow = {
        id: `tmp-${crypto.randomUUID()}`,
        project_id: projectId,
        parent_id: v.parent.id,
        category: v.parent.category,
        item_description: v.item_description,
        estimate_cost: 0,
        actual_cost: v.actual_cost,
        is_unplanned: v.is_unplanned,
        remarks: v.remarks,
        created_at: new Date().toISOString(),
      };
      qc.setQueryData<CostRow[]>(key, [...(prev ?? []), optimistic]);
      setExpanded((p) => ({ ...p, [v.parent.id]: true }));
      return { prev };
    },
    onError: (e: any, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
      toast.error(e?.message ?? "Failed to add sub-item");
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });

  const updateRow = useMutation({
    mutationFn: async (v: { id: string; patch: Partial<CostRow> }) => {
      const { error } = await supabase
        .from("project_costs")
        .update(v.patch)
        .eq("id", v.id);
      if (error) throw error;
    },
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<CostRow[]>(key);
      qc.setQueryData<CostRow[]>(key, (cur) =>
        (cur ?? []).map((r) => (r.id === v.id ? { ...r, ...v.patch } : r)),
      );
      return { prev };
    },
    onError: (e: any, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
      toast.error(e?.message ?? "Failed to update");
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });

  const deleteRowMut = useMutation({
    mutationFn: async (row: CostRow) => {
      // If parent, delete children first (no FK cascade assumed)
      if (!row.parent_id) {
        const { error: childErr } = await supabase
          .from("project_costs")
          .delete()
          .eq("parent_id", row.id);
        if (childErr) throw childErr;
      }
      const { error } = await supabase
        .from("project_costs")
        .delete()
        .eq("id", row.id);
      if (error) throw error;
    },
    onMutate: async (row) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<CostRow[]>(key);
      qc.setQueryData<CostRow[]>(key, (cur) =>
        (cur ?? []).filter(
          (r) => r.id !== row.id && (row.parent_id ? true : r.parent_id !== row.id),
        ),
      );
      return { prev };
    },
    onError: (e: any, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
      toast.error(e?.message ?? "Failed to delete");
    },
    onSuccess: () => toast.success("Deleted"),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });

  const updateLaborEstimate = useMutation({
    mutationFn: async (estimate: number) => {
      const { error } = await supabase
        .from("project_labor_budget")
        .upsert(
          { project_id: projectId, estimate_cost: estimate },
          { onConflict: "project_id" },
        );
      if (error) throw error;
    },
    onMutate: async (estimate) => {
      await qc.cancelQueries({ queryKey: laborBudgetKey });
      const prev = qc.getQueryData<number>(laborBudgetKey);
      qc.setQueryData<number>(laborBudgetKey, estimate);
      return { prev };
    },
    onError: (e: any, _v, ctx) => {
      if (ctx?.prev !== undefined) qc.setQueryData(laborBudgetKey, ctx.prev);
      toast.error(e?.message ?? "Failed to update labor budget");
    },
    onSettled: () => qc.invalidateQueries({ queryKey: laborBudgetKey }),
  });

  // Grand totals across all parents (incl. virtual labor row)
  const grandEstimate = parents.reduce((s, p) => {
    if (p.id === VIRTUAL_LABOR_ID) return s + (Number(p.estimate_cost) || 0);
    return s + (Number(p.estimate_cost) || 0);
  }, 0);
  const grandActual = parents.reduce((s, p) => {
    if (p.id === VIRTUAL_LABOR_ID) return s + (Number(p.actual_cost) || 0);
    const kids = childrenByParent[p.id] ?? [];
    return s + kids.reduce((cs, c) => cs + (Number(c.actual_cost) || 0), 0);
  }, 0);
  const grandVariance = grandEstimate - grandActual;

  return (
    <div className="space-y-4">


      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-serif text-lg">Cost Sheet</h2>
          <p className="text-xs text-muted-foreground">
            Cost breakdown structure (CBS) — parent categories aggregate child
            actuals.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setCrmSyncOpen(true)}
          >
            <CloudDownload className="size-3.5" /> Sync Budget from CRM
          </Button>
          <Button size="sm" onClick={() => setAddParentOpen(true)}>
            <Plus className="size-3.5" /> Add Cost Category
          </Button>
        </div>
      </div>

      <AlertDialog open={crmSyncOpen} onOpenChange={setCrmSyncOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sync Budget from CRM</AlertDialogTitle>
            <AlertDialogDescription>
              This will initialize the project budget based on the CRM Presale
              data. Proceed?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={syncCrm.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={syncCrm.isPending}
              onClick={(e) => {
                e.preventDefault();
                syncCrm.mutate();
              }}
            >
              {syncCrm.isPending ? "Syncing…" : "Proceed"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="rounded-xl border bg-card shadow-[var(--shadow-card)]">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[28%]">Category / Description</TableHead>
              <TableHead className="w-[12%]">Type</TableHead>
              <TableHead className="text-right">Estimate</TableHead>
              <TableHead className="text-right">Actual</TableHead>
              <TableHead className="text-right">Variance</TableHead>
              <TableHead>Remarks</TableHead>
              <TableHead className="w-[120px]" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                  Loading…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && parents.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground py-10">
                  No cost categories yet.
                </TableCell>
              </TableRow>
            )}
            {parents.map((p) => {
              const isVirtual = p.id === VIRTUAL_LABOR_ID;
              const kids = childrenByParent[p.id] ?? [];
              const aggActual = isVirtual
                ? Number(p.actual_cost) || 0
                : kids.reduce((s, c) => s + (Number(c.actual_cost) || 0), 0);
              const estimate = Number(p.estimate_cost) || 0;
              const variance = estimate - aggActual;
              const open = isOpen(p.id) && kids.length > 0;

              return (
                <Fragment key={p.id}>
                  <TableRow
                    className={cn(
                      "font-medium",
                      isVirtual
                        ? "bg-primary/5 hover:bg-primary/10"
                        : "bg-muted/40 hover:bg-muted/60",
                    )}
                  >
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        {isVirtual ? (
                          <Lock
                            className="size-3.5 text-muted-foreground"
                            aria-label="Locked"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => kids.length && toggle(p.id)}
                            className={cn(
                              "inline-flex size-5 items-center justify-center rounded text-muted-foreground hover:text-foreground",
                              !kids.length && "opacity-30 cursor-default",
                            )}
                            aria-label={open ? "Collapse" : "Expand"}
                          >
                            {open ? (
                              <ChevronDown className="size-4" />
                            ) : (
                              <ChevronRight className="size-4" />
                            )}
                          </button>
                        )}
                        <span>{p.item_description}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{p.category}</Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {isVirtual ? (
                        <Input
                          type="number"
                          min="0"
                          step="1"
                          defaultValue={estimate}
                          key={estimate}
                          className="h-7 w-28 ml-auto text-right tabular-nums"
                          onBlur={(e) => {
                            const v = Number(e.target.value);
                            if (!isFinite(v) || v < 0) return;
                            if (v === estimate) return;
                            updateLaborEstimate.mutate(v);
                          }}
                          title="Budget for auto-calculated labor"
                        />
                      ) : (
                        currency(estimate)
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <div className="flex items-center justify-end gap-1">
                        {isVirtual && (
                          <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                            from tasks
                          </span>
                        )}
                        <span>{currency(aggActual)}</span>
                      </div>
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right tabular-nums font-medium",
                        variance < 0
                          ? "text-destructive"
                          : "text-muted-foreground",
                      )}
                    >
                      {currency(variance)}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {p.remarks ?? "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      {isVirtual ? (
                        <span className="text-[11px] text-muted-foreground italic pr-2">
                          Edit via Tasks
                        </span>
                      ) : (
                        <div className="flex items-center justify-end gap-0.5">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-7"
                            onClick={() => setAddChildFor(p)}
                            title="Add sub-item"
                          >
                            <Plus className="size-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-7"
                            onClick={() => setEditRow(p)}
                            title="Edit"
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                            onClick={() => setDeleteRow(p)}
                            title="Delete"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>


                  {open &&
                    kids.map((c) => {
                      const cEst = Number(c.estimate_cost) || 0;
                      const cAct = Number(c.actual_cost) || 0;
                      const cVar = cEst - cAct;
                      return (
                        <TableRow key={c.id}>
                          <TableCell>
                            <div className="flex items-center gap-2 pl-8">
                              <span className="text-sm">
                                {c.item_description}
                              </span>
                              {c.is_unplanned && (
                                <Badge className="bg-destructive/15 text-destructive ring-1 ring-inset ring-destructive/30 hover:bg-destructive/15">
                                  Unplanned
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-muted-foreground text-xs">
                            {c.category}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground">
                            {cEst ? currency(cEst) : "—"}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {currency(cAct)}
                          </TableCell>
                          <TableCell
                            className={cn(
                              "text-right tabular-nums",
                              cEst > 0 && cVar < 0 && "text-destructive",
                              cEst === 0 && "text-muted-foreground",
                            )}
                          >
                            {cEst ? currency(cVar) : "—"}
                          </TableCell>
                          <TableCell className="text-muted-foreground text-xs">
                            <div className="flex flex-col gap-1">
                              <span>{c.remarks ?? "—"}</span>
                              {c.receipt_urls && c.receipt_urls.length > 0 && (
                                <div className="flex items-center gap-1.5 flex-wrap mt-1">
                                  {c.receipt_urls.map((url, idx) => (
                                    <a
                                      key={idx}
                                      href={url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 text-[10px] text-blue-500 hover:text-blue-600 bg-blue-500/10 px-1.5 py-0.5 rounded"
                                      title="View receipt"
                                    >
                                      <Paperclip className="size-3" />
                                      Receipt {idx + 1}
                                    </a>
                                  ))}
                                </div>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-0.5">
                              <Button
                                size="icon"
                                variant="ghost"
                                className="size-7"
                                onClick={() => setEditRow(c)}
                                title="Edit"
                              >
                                <Pencil className="size-3.5" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="size-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                                onClick={() => setDeleteRow(c)}
                                title="Delete"
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                </Fragment>
              );
            })}
          </TableBody>
          {!isLoading && parents.length > 0 && (
            <TableFooter>
              <TableRow className="bg-muted/60 font-semibold border-t-2">
                <TableCell colSpan={2}>Grand Total</TableCell>
                <TableCell className="text-right tabular-nums">
                  {currency(grandEstimate)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {currency(grandActual)}
                </TableCell>
                <TableCell
                  className={cn(
                    "text-right tabular-nums",
                    grandVariance < 0
                      ? "text-destructive"
                      : "text-success",
                  )}
                >
                  {currency(grandVariance)}
                </TableCell>
                <TableCell colSpan={2} />
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>

      <AddParentDialog
        open={addParentOpen}
        onOpenChange={setAddParentOpen}
        onSubmit={(v) => addParent.mutate(v)}
      />
      <AddChildDialog
        parent={addChildFor}
        onOpenChange={(v) => !v && setAddChildFor(null)}
        projectId={projectId}
        onSubmit={(v) => {
          addChild.mutate({
            parent: v.parent,
            item_description: v.item_description,
            actual_cost: v.actual_cost,
            is_unplanned: v.is_unplanned,
            remarks: v.remarks,
            receipt_urls: v.receipt_urls,
          });
        }}
      />
      <EditCostDialog
        row={editRow}
        actualSum={
          editRow && !editRow.parent_id
            ? (childrenByParent[editRow.id] ?? []).reduce(
                (s, c) => s + (Number(c.actual_cost) || 0),
                0,
              )
            : 0
        }
        onOpenChange={(o) => !o && setEditRow(null)}
        onSubmit={(patch) => {
          if (editRow) updateRow.mutate({ id: editRow.id, patch });
        }}
      />
      <AlertDialog
        open={!!deleteRow}
        onOpenChange={(o) => !o && setDeleteRow(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete cost item?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteRow && !deleteRow.parent_id
                ? "This will also delete all itemized actual costs under this category."
                : "This action cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (deleteRow) deleteRowMut.mutate(deleteRow);
                setDeleteRow(null);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}


// ---------------- Add Parent Dialog ----------------
const parentSchema = z.object({
  category: z.enum([
    "Labor",
    "Material",
    "Outsource",
    "Travel",
    "Miscellaneous",
  ]),
  item_description: z.string().trim().min(1, "Required").max(200),
  estimate_cost: z.coerce.number().min(0),
});
type ParentForm = z.infer<typeof parentSchema>;

function AddParentDialog({
  open,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSubmit: (v: ParentForm) => void;
}) {
  const form = useForm<ParentForm>({
    resolver: zodResolver(parentSchema),
    defaultValues: {
      category: "Labor",
      item_description: "",
      estimate_cost: 0,
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) form.reset();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">
            New cost category
          </DialogTitle>
          <DialogDescription>
            A parent item groups related sub-items.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit((v) => {
              onSubmit(v);
              onOpenChange(false);
              form.reset();
            })}
            className="space-y-4"
          >
            <FormField
              control={form.control}
              name="category"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Category</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {CATEGORIES.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="item_description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Description</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g. Engineering Labor" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="estimate_cost"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Estimate cost</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="space-y-2">
              <Label>Actual cost</Label>
              <Input type="text" value={currency(0)} disabled readOnly />
              <p className="text-[11px] text-muted-foreground">
                Auto-calculated from child items as they are added.
              </p>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit">Add category</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------- Add Child Dialog ----------------
const childSchema = z.object({
  item_description: z.string().trim().min(1, "Required").max(200),
  actual_cost: z.coerce.number().min(0),
  is_unplanned: z.boolean(),
  remarks: z.string().trim().max(500).optional().or(z.literal("")),
});
type ChildForm = z.infer<typeof childSchema>;

function AddChildDialog({
  parent,
  onOpenChange,
  onSubmit,
  projectId,
}: {
  parent: CostRow | null;
  onOpenChange: (o: boolean) => void;
  onSubmit: (v: {
    parent: CostRow;
    item_description: string;
    actual_cost: number;
    is_unplanned: boolean;
    remarks: string | null;
    receipt_urls: string[] | null;
  }) => void;
  projectId: string;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [isUploading, setIsUploading] = useState(false);

  const form = useForm<ChildForm>({
    resolver: zodResolver(childSchema),
    defaultValues: {
      item_description: "",
      actual_cost: 0,
      is_unplanned: false,
      remarks: "",
    },
  });

  return (
    <Dialog
      open={!!parent}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) form.reset();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Add sub-item</DialogTitle>
          <DialogDescription>
            Under <span className="font-medium">{parent?.item_description}</span>
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(async (v) => {
              if (!parent) return;
              setIsUploading(true);
              let uploadedUrls: string[] = [];
              try {
                if (files.length > 0) {
                  for (const file of files) {
                    const fileExt = file.name.split('.').pop();
                    const fileName = `${Math.random().toString(36).substring(2)}.${fileExt}`;
                    const filePath = `${projectId}/${fileName}`;
                    
                    const { error: uploadError } = await supabase.storage
                      .from("project_attachments")
                      .upload(filePath, file);
                      
                    if (uploadError) throw uploadError;
                    
                    const { data: { publicUrl } } = supabase.storage
                      .from("project_attachments")
                      .getPublicUrl(filePath);
                      
                    uploadedUrls.push(publicUrl);
                  }
                }
                onSubmit({
                  parent,
                  item_description: v.item_description,
                  actual_cost: v.actual_cost,
                  is_unplanned: v.is_unplanned,
                  remarks: v.remarks ? v.remarks : null,
                  receipt_urls: uploadedUrls.length > 0 ? uploadedUrls : null,
                });
                onOpenChange(false);
                form.reset();
                setFiles([]);
              } catch (err: any) {
                toast.error(err.message || "Upload failed");
              } finally {
                setIsUploading(false);
              }
            })}
            className="space-y-4"
          >
            <FormField
              control={form.control}
              name="item_description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Description</FormLabel>
                  <FormControl>
                    <Input placeholder="What was spent on?" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="actual_cost"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Actual cost</FormLabel>
                  <FormControl>
                    <Input type="number" min="0" step="0.01" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="is_unplanned"
              render={({ field }) => (
                <FormItem className="flex items-center gap-2 space-y-0">
                  <FormControl>
                    <Checkbox
                      checked={field.value}
                      onCheckedChange={(c) => field.onChange(!!c)}
                    />
                  </FormControl>
                  <FormLabel className="!mt-0">Is unplanned?</FormLabel>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="remarks"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Remarks</FormLabel>
                  <FormControl>
                    <Textarea rows={2} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            
            <div className="space-y-2">
              <label className="text-sm font-medium">Receipts / Invoices</label>
              {files.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-2">
                  {files.map((file, idx) => (
                    <div key={idx} className="relative group rounded bg-muted flex items-center justify-center p-1 border h-12 w-12 text-xs text-center overflow-hidden">
                      {file.type.startsWith('image/') ? (
                        <ImageIcon className="h-5 w-5 text-muted-foreground opacity-50" />
                      ) : (
                        <FileText className="h-5 w-5 text-muted-foreground opacity-50" />
                      )}
                      <button
                        type="button"
                        onClick={() => setFiles(prev => prev.filter((_, i) => i !== idx))}
                        className="absolute -top-1.5 -right-1.5 bg-destructive text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="relative">
                <Input
                  type="file"
                  multiple
                  accept="image/*,application/pdf"
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full z-10"
                  onChange={(e) => {
                    if (e.target.files) {
                      setFiles(prev => [...prev, ...Array.from(e.target.files!)]);
                    }
                  }}
                />
                <Button type="button" variant="outline" size="sm" className="w-full gap-1.5 border-dashed pointer-events-none">
                  <Paperclip className="h-4 w-4 text-muted-foreground" />
                  <span className="text-muted-foreground">Attach receipt</span>
                </Button>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isUploading}>
                {isUploading ? "Uploading…" : "Add sub-item"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------- Edit Cost Dialog ----------------
const editParentSchema = z.object({
  kind: z.literal("parent"),
  category: z.enum(["Labor", "Material", "Outsource", "Travel", "Miscellaneous"]),
  item_description: z.string().trim().min(1, "Required").max(200),
  estimate_cost: z.coerce.number().min(0),
});
const editChildSchema = z.object({
  kind: z.literal("child"),
  item_description: z.string().trim().min(1, "Required").max(200),
  actual_cost: z.coerce.number().min(0),
  is_unplanned: z.boolean(),
  remarks: z.string().trim().max(500).optional().or(z.literal("")),
});

function EditCostDialog({
  row,
  actualSum = 0,
  onOpenChange,
  onSubmit,
}: {
  row: CostRow | null;
  actualSum?: number;
  onOpenChange: (o: boolean) => void;
  onSubmit: (patch: Partial<CostRow>) => void;
}) {
  const isParent = row ? !row.parent_id : true;
  const [files, setFiles] = useState<File[]>([]);
  const [isUploading, setIsUploading] = useState(false);

  const form = useForm<any>({
    resolver: zodResolver((isParent ? editParentSchema : editChildSchema) as any),
    values: row
      ? isParent
        ? {
            kind: "parent",
            category: row.category,
            item_description: row.item_description,
            estimate_cost: Number(row.estimate_cost) || 0,
          }
        : {
            kind: "child",
            item_description: row.item_description,
            actual_cost: Number(row.actual_cost) || 0,
            is_unplanned: !!row.is_unplanned,
            remarks: row.remarks ?? "",
          }
      : undefined,
  });

  return (
    <Dialog open={!!row} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">
            Edit {isParent ? "category" : "sub-item"}
          </DialogTitle>
          <DialogDescription>
            Update the details for this cost row.
          </DialogDescription>
        </DialogHeader>
        {row && (
          <Form {...form}>
            <form
              onSubmit={form.handleSubmit(async (v: any) => {
                if (isParent) {
                  onSubmit({
                    category: v.category,
                    item_description: v.item_description,
                    estimate_cost: v.estimate_cost,
                  });
                  onOpenChange(false);
                  return;
                }

                setIsUploading(true);
                let uploadedUrls: string[] = [];
                try {
                  if (files.length > 0) {
                    for (const file of files) {
                      const fileExt = file.name.split('.').pop();
                      const fileName = `${Math.random().toString(36).substring(2)}.${fileExt}`;
                      const filePath = `${row.project_id}/${fileName}`;
                      
                      const { error: uploadError } = await supabase.storage
                        .from("project_attachments")
                        .upload(filePath, file);
                        
                      if (uploadError) throw uploadError;
                      
                      const { data: { publicUrl } } = supabase.storage
                        .from("project_attachments")
                        .getPublicUrl(filePath);
                        
                      uploadedUrls.push(publicUrl);
                    }
                  }

                  const finalUrls = [...(row?.receipt_urls || []), ...uploadedUrls];

                  onSubmit({
                    item_description: v.item_description,
                    actual_cost: v.actual_cost,
                    is_unplanned: v.is_unplanned,
                    remarks: v.remarks ? v.remarks : null,
                    receipt_urls: finalUrls.length > 0 ? finalUrls : null,
                  });
                  onOpenChange(false);
                  setFiles([]);
                } catch (err: any) {
                  toast.error(err.message || "Upload failed");
                } finally {
                  setIsUploading(false);
                }
              })}
              className="space-y-4"
            >
              {isParent ? (
                <>
                  <FormField
                    control={form.control}
                    name="category"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Category</FormLabel>
                        <Select value={field.value} onValueChange={field.onChange}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {CATEGORIES.map((c) => (
                              <SelectItem key={c} value={c}>
                                {c}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="item_description"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Description</FormLabel>
                        <FormControl>
                          <Input {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="estimate_cost"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Estimate cost</FormLabel>
                        <FormControl>
                          <Input type="number" min="0" step="0.01" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <div className="space-y-2">
                    <Label>Actual cost</Label>
                    <Input type="text" value={currency(actualSum)} disabled readOnly />
                    <p className="text-[11px] text-muted-foreground">
                      Auto-calculated from child items.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <FormField
                    control={form.control}
                    name="item_description"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Description</FormLabel>
                        <FormControl>
                          <Input {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="actual_cost"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Actual cost</FormLabel>
                        <FormControl>
                          <Input type="number" min="0" step="0.01" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="is_unplanned"
                    render={({ field }) => (
                      <FormItem className="flex items-center gap-2 space-y-0">
                        <FormControl>
                          <Checkbox
                            checked={field.value}
                            onCheckedChange={(c) => field.onChange(!!c)}
                          />
                        </FormControl>
                        <FormLabel className="!mt-0">Is unplanned?</FormLabel>
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="remarks"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Remarks</FormLabel>
                        <FormControl>
                          <Textarea rows={2} {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <div className="space-y-2 mt-4">
                    <label className="text-sm font-medium">Receipts / Invoices</label>
                    
                    {row?.receipt_urls && row.receipt_urls.length > 0 && (
                      <div className="flex flex-wrap gap-2 mb-2">
                        {row.receipt_urls.map((url, idx) => (
                          <a key={`exist-${idx}`} href={url} target="_blank" rel="noreferrer" className="block border rounded overflow-hidden">
                            {url.match(/\.(jpeg|jpg|gif|png)$/) != null ? (
                              <img src={url} alt="Receipt" className="h-12 w-12 object-cover hover:opacity-80 transition-opacity" />
                            ) : (
                              <div className="h-12 w-12 bg-muted flex items-center justify-center hover:bg-muted/80 transition-colors">
                                <FileText className="h-5 w-5 text-muted-foreground" />
                              </div>
                            )}
                          </a>
                        ))}
                      </div>
                    )}

                    {files.length > 0 && (
                      <div className="flex flex-wrap gap-2 mb-2">
                        {files.map((file, idx) => (
                          <div key={idx} className="relative group rounded bg-muted flex items-center justify-center p-1 border h-12 w-12 text-xs text-center overflow-hidden">
                            {file.type.startsWith('image/') ? (
                              <ImageIcon className="h-5 w-5 text-muted-foreground opacity-50" />
                            ) : (
                              <FileText className="h-5 w-5 text-muted-foreground opacity-50" />
                            )}
                            <button
                              type="button"
                              onClick={() => setFiles(prev => prev.filter((_, i) => i !== idx))}
                              className="absolute -top-1.5 -right-1.5 bg-destructive text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="relative">
                      <Input
                        type="file"
                        multiple
                        accept="image/*,application/pdf"
                        className="absolute inset-0 opacity-0 cursor-pointer w-full h-full z-10"
                        onChange={(e) => {
                          if (e.target.files) {
                            setFiles(prev => [...prev, ...Array.from(e.target.files!)]);
                          }
                        }}
                      />
                      <Button type="button" variant="outline" size="sm" className="w-full gap-1.5 border-dashed pointer-events-none">
                        <Paperclip className="h-4 w-4 text-muted-foreground" />
                        <span className="text-muted-foreground">Attach more receipts</span>
                      </Button>
                    </div>
                  </div>
                </>
              )}
              <DialogFooter className="pt-2">
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={isUploading}>{isUploading ? "Saving..." : "Save changes"}</Button>
              </DialogFooter>
            </form>
          </Form>
        )}
      </DialogContent>
    </Dialog>
  );
}
