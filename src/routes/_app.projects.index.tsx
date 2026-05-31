import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Plus, List, GanttChartSquare } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { StatusBadge, type ProjectStatus } from "@/lib/status";
import { DataTable } from "@/components/data-table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MultiSelect } from "@/components/ui/multi-select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

type ProjectRow = {
  id: string;
  code: string;
  name: string;
  customer: string | null;
  status: ProjectStatus;
  contract_value: number | null;
  manager_id: string | null;
  start_date: string | null;
  end_date: string | null;
  manager_name?: string | null;
  manager_avatar?: string | null;
  total_tasks?: number;
  completed_tasks?: number;
};

export const Route = createFileRoute("/_app/projects/")({
  head: () => ({ meta: [{ title: "Projects — Atelier PM" }] }),
  component: ProjectsPage,
});

function ProjectsPage() {
  const { roles, user } = useAuth();
  const canCreate = roles.includes("admin") || roles.includes("head_pm");
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"list" | "timeline">("list");
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [managerFilter, setManagerFilter] = useState<string[]>([]);

  const { data: projects, isLoading } = useQuery({
    queryKey: ["projects"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("projects")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      const rows = (data ?? []) as any[];
      const ids = Array.from(new Set(rows.map((r) => r.manager_id).filter(Boolean))) as string[];
      const profilesById: Record<string, { full_name: string | null; email: string | null; avatar_url: string | null }> = {};
      if (ids.length > 0) {
        const { data: profs } = await supabase
          .from("profiles")
          .select("id, full_name, email, avatar_url")
          .in("id", ids);
        for (const p of profs ?? []) {
          profilesById[(p as any).id] = {
            full_name: (p as any).full_name,
            email: (p as any).email,
            avatar_url: (p as any).avatar_url,
          };
        }
      }
      const { data: summary } = await (supabase as any)
        .from("project_summary_view")
        .select("project_id, total_tasks, completed_tasks");
      const summaryById: Record<string, { total_tasks: number; completed_tasks: number }> = {};
      for (const s of (summary ?? []) as any[]) {
        summaryById[s.project_id] = {
          total_tasks: Number(s.total_tasks) || 0,
          completed_tasks: Number(s.completed_tasks) || 0,
        };
      }
      return rows.map((r) => {
        const prof = r.manager_id ? profilesById[r.manager_id] : null;
        const sm = summaryById[r.id];
        return {
          ...r,
          manager_name: prof?.full_name || prof?.email || null,
          manager_avatar: prof?.avatar_url || null,
          total_tasks: sm?.total_tasks ?? 0,
          completed_tasks: sm?.completed_tasks ?? 0,
        } as ProjectRow;
      });
    },
  });

  const allRows = (projects ?? []) as ProjectRow[];

  const managerOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of allRows) {
      if (r.manager_id && !seen.has(r.manager_id)) {
        seen.set(r.manager_id, r.manager_name || "Manager");
      }
    }
    const opts = Array.from(seen.entries()).map(([id, name]) => ({ value: id, label: name }));
    return [{ value: "__unassigned__", label: "⚠️ Unassigned" }, ...opts];
  }, [allRows]);

  const filteredRows = useMemo(() => {
    return allRows.filter((r) => {
      if (statusFilter.length > 0 && !statusFilter.includes(r.status)) return false;
      if (managerFilter.length > 0) {
        const key = r.manager_id ?? "__unassigned__";
        if (!managerFilter.includes(key)) return false;
      }
      return true;
    });
  }, [allRows, statusFilter, managerFilter]);

  return (
    <div className="max-w-7xl mx-auto px-6 py-10">
      <header className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <p className="text-xs text-muted-foreground">Portfolio</p>
          <h1 className="font-serif text-3xl mt-1">Projects</h1>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <MultiSelect
            label="Managers"
            placeholder="All Managers"
            value={managerFilter}
            onChange={setManagerFilter}
            options={managerOptions}
            width="w-[210px]"
          />
          <MultiSelect
            label="Statuses"
            placeholder="All Statuses"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: "planning", label: "Planning" },
              { value: "active", label: "Active" },
              { value: "on_hold", label: "On Hold" },
              { value: "completed", label: "Completed" },
              { value: "cancelled", label: "Cancelled" },
            ]}
            width="w-[190px]"
          />
          <Tabs value={view} onValueChange={(v) => setView(v as any)}>
            <TabsList>
              <TabsTrigger value="list"><List className="size-3.5 mr-1" />List</TabsTrigger>
              <TabsTrigger value="timeline"><GanttChartSquare className="size-3.5 mr-1" />Timeline</TabsTrigger>
            </TabsList>
          </Tabs>
          {canCreate ? (
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus className="size-3.5" /> New project
            </Button>
          ) : null}
        </div>
      </header>

      <div className="mt-8">
        {view === "list" ? (
          <DataTable
            columns={projectColumns}
            data={filteredRows}
            isLoading={isLoading}
            emptyMessage="No projects match the current filters."
            pageSize={10}
          />
        ) : (
          <TimelineView rows={filteredRows} />
        )}
      </div>

      {user && (
        <NewProjectDialog
          open={open}
          onOpenChange={setOpen}
          userId={user.id}
        />
      )}
    </div>
  );
}

const projectColumns: ColumnDef<ProjectRow>[] = [
  {
    accessorKey: "code",
    header: "Code",
    cell: ({ row }) => (
      <span className="font-mono text-xs text-muted-foreground">{row.original.code}</span>
    ),
  },
  {
    accessorKey: "name",
    header: "Name",
    cell: ({ row }) => (
      <Link
        to="/projects/$id"
        params={{ id: row.original.id }}
        className="font-medium hover:underline"
      >
        {row.original.name}
      </Link>
    ),
  },
  {
    accessorKey: "customer",
    header: "Customer",
    cell: ({ row }) => (
      <span className="text-muted-foreground">{row.original.customer ?? "—"}</span>
    ),
  },
  {
    id: "manager",
    header: "Manager",
    cell: ({ row }) => <ManagerInline row={row.original} />,
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
  {
    accessorKey: "contract_value",
    header: () => <div className="text-right">Contract</div>,
    cell: ({ row }) => (
      <div className="text-right tabular-nums">
        {row.original.contract_value
          ? `฿${Number(row.original.contract_value).toLocaleString()}`
          : "—"}
      </div>
    ),
    sortingFn: (a, b) =>
      Number(a.original.contract_value ?? 0) - Number(b.original.contract_value ?? 0),
  },
];

function ManagerInline({ row }: { row: ProjectRow }) {
  if (!row.manager_id) {
    return (
      <span className="inline-flex items-center rounded-full bg-destructive/15 text-destructive px-2 py-0.5 text-[10px] font-medium">
        ⚠️ Unassigned
      </span>
    );
  }
  const name = row.manager_name || "Assigned";
  const initials = name.split(/\s+/).map((s) => s[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
  return (
    <div className="flex items-center gap-2">
      <div className="size-6 rounded-full bg-muted text-[10px] font-medium flex items-center justify-center overflow-hidden">
        {row.manager_avatar ? (
          <img src={row.manager_avatar} alt={name} className="size-full object-cover" />
        ) : (
          <span>{initials}</span>
        )}
      </div>
      <span className="text-xs">{name}</span>
    </div>
  );
}

// ------------------------- Timeline (Gantt) View -------------------------

const STATUS_BAR_COLOR: Record<string, string> = {
  planning: "bg-slate-400",
  active: "bg-blue-500",
  on_hold: "bg-amber-500",
  completed: "bg-emerald-500",
  cancelled: "bg-red-500",
};

function TimelineView({ rows }: { rows: ProjectRow[] }) {
  const dated = rows.filter((r) => r.start_date && r.end_date);
  const undated = rows.filter((r) => !r.start_date || !r.end_date);

  const { months, minTime, totalDays } = useMemo(() => {
    if (dated.length === 0) return { months: [] as { label: string; days: number }[], minTime: 0, totalDays: 0 };
    let min = Infinity;
    let max = -Infinity;
    for (const r of dated) {
      const s = new Date(`${r.start_date}T00:00:00`).getTime();
      const e = new Date(`${r.end_date}T00:00:00`).getTime();
      if (s < min) min = s;
      if (e > max) max = e;
    }
    // Pad to month boundaries
    const start = new Date(min);
    start.setDate(1);
    const end = new Date(max);
    end.setMonth(end.getMonth() + 1, 1);
    const months: { label: string; days: number }[] = [];
    const cur = new Date(start);
    while (cur < end) {
      const next = new Date(cur);
      next.setMonth(next.getMonth() + 1);
      const days = Math.round((next.getTime() - cur.getTime()) / 86400000);
      months.push({
        label: cur.toLocaleString("en", { month: "short", year: "2-digit" }),
        days,
      });
      cur.setMonth(cur.getMonth() + 1);
    }
    const totalDays = Math.round((end.getTime() - start.getTime()) / 86400000);
    return { months, minTime: start.getTime(), totalDays };
  }, [dated]);

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border bg-surface-muted/40 py-16 text-center text-sm text-muted-foreground">
        No projects match the current filters.
      </div>
    );
  }

  const LEFT_W = 280;
  const DAY_PX = 6;
  const timelineW = totalDays * DAY_PX;

  return (
    <div className="rounded-xl border bg-card overflow-hidden">
      <div className="overflow-x-auto">
        <div style={{ minWidth: LEFT_W + timelineW }}>
          {/* Header row */}
          <div className="flex border-b bg-surface-muted/30 sticky top-0 z-10">
            <div className="shrink-0 px-4 py-2 text-xs font-medium text-muted-foreground border-r" style={{ width: LEFT_W }}>
              Project
            </div>
            <div className="flex" style={{ width: timelineW }}>
              {months.map((m, i) => (
                <div
                  key={i}
                  className="text-xs text-muted-foreground border-r px-2 py-2 text-center"
                  style={{ width: m.days * DAY_PX }}
                >
                  {m.label}
                </div>
              ))}
            </div>
          </div>

          {/* Rows */}
          {dated.map((r) => {
            const s = new Date(`${r.start_date}T00:00:00`).getTime();
            const e = new Date(`${r.end_date}T00:00:00`).getTime();
            const offsetDays = Math.max(0, Math.round((s - minTime) / 86400000));
            const durationDays = Math.max(1, Math.round((e - s) / 86400000) + 1);
            const barColor = STATUS_BAR_COLOR[r.status] ?? "bg-slate-400";
            return (
              <div key={r.id} className="flex border-b hover:bg-muted/30 group">
                <div className="shrink-0 px-4 py-3 border-r flex items-center gap-3" style={{ width: LEFT_W }}>
                  <div className="min-w-0 flex-1">
                    <Link
                      to="/projects/$id"
                      params={{ id: r.id }}
                      className="text-sm font-medium hover:underline block truncate"
                    >
                      {r.name}
                    </Link>
                    <div className="flex items-center gap-2 mt-1">
                      <StatusBadge status={r.status} />
                      <ManagerInline row={r} />
                    </div>
                  </div>
                </div>
                <div className="relative" style={{ width: timelineW, height: 56 }}>
                  {(() => {
                    const total = r.total_tasks ?? 0;
                    const done = r.completed_tasks ?? 0;
                    const pct = total > 0 ? Math.min(100, Math.max(0, Math.round((done / total) * 100))) : 0;
                    const barW = durationDays * DAY_PX;
                    const label = barW > 90
                      ? `[ ${pct}% ] ${r.start_date} → ${r.end_date}`
                      : barW > 50
                        ? `${pct}%`
                        : "";
                    return (
                      <div
                        className={`absolute top-1/2 -translate-y-1/2 h-6 rounded-md ${barColor} shadow-sm overflow-hidden`}
                        style={{ left: offsetDays * DAY_PX, width: barW, position: "absolute" }}
                        title={`${r.start_date} → ${r.end_date} · Progress: ${pct}% (${done}/${total})`}
                      >
                        <div
                          className="absolute left-0 top-0 h-full bg-black/25"
                          style={{ width: `${pct}%` }}
                        />
                        <div className="relative z-10 flex items-center h-full px-2 text-[10px] font-medium text-white truncate">
                          {label}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            );
          })}

          {/* Undated rows */}
          {undated.map((r) => (
            <div key={r.id} className="flex border-b hover:bg-muted/30">
              <div className="shrink-0 px-4 py-3 border-r flex items-center gap-3" style={{ width: LEFT_W }}>
                <div className="min-w-0 flex-1">
                  <Link
                    to="/projects/$id"
                    params={{ id: r.id }}
                    className="text-sm font-medium hover:underline block truncate"
                  >
                    {r.name}
                  </Link>
                  <div className="flex items-center gap-2 mt-1">
                    <StatusBadge status={r.status} />
                    <ManagerInline row={r} />
                  </div>
                </div>
              </div>
              <div className="flex items-center px-4 text-xs text-muted-foreground italic" style={{ width: Math.max(timelineW, 200), height: 56 }}>
                Dates not set
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ------------------------- New Project Dialog -------------------------

const projectSchema = z
  .object({
    name: z.string().trim().min(1, "Project name is required").max(120),
    customer: z.string().trim().max(120).optional().or(z.literal("")),
    contract_value: z
      .string()
      .optional()
      .refine((v) => !v || (!Number.isNaN(Number(v)) && Number(v) >= 0), {
        message: "Must be a positive number",
      }),
    start_date: z.string().optional().or(z.literal("")),
    end_date: z.string().optional().or(z.literal("")),
    manager_id: z.string().optional().or(z.literal("")),
  })
  .refine(
    (v) => !v.start_date || !v.end_date || v.start_date <= v.end_date,
    { message: "End date must be after start date", path: ["end_date"] },
  );

type ProjectForm = z.infer<typeof projectSchema>;

function NewProjectDialog({
  open,
  onOpenChange,
  userId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
}) {
  const qc = useQueryClient();
  const form = useForm<ProjectForm>({
    resolver: zodResolver(projectSchema),
    defaultValues: {
      name: "",
      customer: "",
      contract_value: "",
      start_date: "",
      end_date: "",
      manager_id: "",
    },
  });

  const { data: profiles = [] } = useQuery({
    queryKey: ["profiles-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email")
        .order("full_name", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
    enabled: open,
  });

  const create = useMutation({
    mutationFn: async (v: ProjectForm) => {
      const { error } = await supabase.from("projects").insert({
        name: v.name,
        customer: v.customer || null,
        contract_value: v.contract_value ? Number(v.contract_value) : 0,
        start_date: v.start_date || null,
        end_date: v.end_date || null,
        manager_id: v.manager_id && v.manager_id !== "__none__" ? v.manager_id : null,
        created_by: userId,
        pm_owner: userId,
        code: "",
      } as any);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      qc.invalidateQueries({ queryKey: ["project-summary-view"] });
      toast.success("Project created");
      form.reset();
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to create project"),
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
          <DialogTitle className="font-serif text-xl">New project</DialogTitle>
          <DialogDescription>
            Add a project to your portfolio. You can refine details later.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit((v) => create.mutate(v))}
            className="space-y-4"
          >
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Project name</FormLabel>
                  <FormControl>
                    <Input placeholder="Acme rebrand" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="customer"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Customer</FormLabel>
                  <FormControl>
                    <Input placeholder="Optional" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="start_date"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Start date</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="end_date"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>End date</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="manager_id"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Project Manager</FormLabel>
                  <Select
                    value={field.value || "__none__"}
                    onValueChange={(v) => field.onChange(v === "__none__" ? "" : v)}
                  >
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a manager" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="__none__">— Unassigned —</SelectItem>
                      {profiles.map((p: any) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.full_name || p.email || p.id}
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
              name="contract_value"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Contract value (THB)</FormLabel>
                  <FormControl>
                    <Input type="number" min={0} placeholder="0" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Creating…" : "Create project"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
