import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import {
  Briefcase, Wallet, TrendingDown, TrendingUp, AlertTriangle, Sun, Moon,
} from "lucide-react";
import { motion } from "framer-motion";
import { useTheme } from "@/hooks/use-theme";
import { Button } from "@/components/ui/button";

const CHART_COLORS = {
  budget: "#6366f1",    // Indigo
  spent: "#10b981",     // Emerald
  planned: "#3b82f6",   // Blue
  unplanned: "#ef4444", // Red
};

export const Route = createFileRoute("/_app/dashboard")({
  head: () => ({ meta: [{ title: "Executive Dashboard — Atelier PM" }] }),
  component: Dashboard,
});

type ProjectSummary = {
  project_id: string;
  project_name: string;
  project_status: string;
  total_tasks: number;
  completed_tasks: number;
  total_budget: number;
  total_spent: number;
  cost_variance: number;
  total_unplanned_spent: number;
};

const fmt = (n: number) =>
  new Intl.NumberFormat("th-TH", { style: "currency", currency: "THB", maximumFractionDigits: 2 }).format(n || 0);

function Dashboard() {
  const { data, isLoading } = useQuery({
    queryKey: ["project-summary-view"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("project_summary_view")
        .select("*");
      if (error) throw error;
      return (data ?? []) as ProjectSummary[];
    },
  });

  const { data: managerMap = {} } = useQuery({
    queryKey: ["projects-managers"],
    queryFn: async () => {
      const { data: projs, error: e1 } = await supabase
        .from("projects")
        .select("id, manager_id");
      if (e1) throw e1;
      const ids = Array.from(
        new Set((projs ?? []).map((p: any) => p.manager_id).filter(Boolean)),
      ) as string[];
      let profilesById: Record<string, { full_name: string | null; email: string | null; avatar_url: string | null }> = {};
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
      const map: Record<string, { manager_id: string | null; profile: typeof profilesById[string] | null }> = {};
      for (const p of projs ?? []) {
        const mid = (p as any).manager_id as string | null;
        map[(p as any).id] = { manager_id: mid, profile: mid ? profilesById[mid] ?? null : null };
      }
      return map;
    },
  });


  const allRows = data ?? [];
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [managerFilter, setManagerFilter] = useState<string[]>([]);

  const managerOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const pid of Object.keys(managerMap)) {
      const e = managerMap[pid];
      if (e?.manager_id) {
        const name = e.profile?.full_name || e.profile?.email || "Manager";
        if (!seen.has(e.manager_id)) seen.set(e.manager_id, name);
      }
    }
    const opts = Array.from(seen.entries()).map(([id, name]) => ({ value: id, label: name }));
    return [{ value: "__unassigned__", label: "⚠️ Unassigned" }, ...opts];
  }, [managerMap]);

  const rows = useMemo(() => {
    return allRows.filter((r) => {
      if (statusFilter.length > 0) {
        const s = String(r.project_status ?? "").toLowerCase();
        if (!statusFilter.includes(s)) return false;
      }
      if (managerFilter.length > 0) {
        const mid = managerMap[r.project_id]?.manager_id ?? null;
        const key = mid ?? "__unassigned__";
        if (!managerFilter.includes(key)) return false;
      }
      return true;
    });
  }, [allRows, statusFilter, managerFilter, managerMap]);

  const activeCount = rows.filter(
    (r) => !["completed", "cancelled", "archived"].includes(String(r.project_status ?? "").toLowerCase()),
  ).length;
  const totalBudget = rows.reduce((s, r) => s + Number(r.total_budget || 0), 0);
  const totalSpent = rows.reduce((s, r) => s + Number(r.total_spent || 0), 0);
  const totalVariance = totalBudget - totalSpent;
  const totalUnplanned = rows.reduce((s, r) => s + Number(r.total_unplanned_spent || 0), 0);
  const totalPlanned = Math.max(totalSpent - totalUnplanned, 0);

  const barData = [...rows]
    .sort((a, b) => Number(b.total_budget || 0) - Number(a.total_budget || 0))
    .slice(0, 10)
    .map((r) => ({
      name: r.project_name.length > 14 ? r.project_name.slice(0, 12) + "…" : r.project_name,
      Budget: Number(r.total_budget || 0),
      Spent: Number(r.total_spent || 0),
    }));

  const pieData = [
    { name: "Planned", value: totalPlanned },
    { name: "Unplanned", value: totalUnplanned },
  ];

  const kpis = [
    { label: "Active Projects", value: activeCount.toString(), icon: Briefcase, tone: "text-foreground" },
    { label: "Total Budget", value: fmt(totalBudget), icon: Wallet, tone: "text-foreground" },
    { label: "Total Spent", value: fmt(totalSpent), icon: TrendingUp, tone: "text-foreground" },
    {
      label: "Overall Variance",
      value: fmt(totalVariance),
      icon: totalVariance < 0 ? AlertTriangle : TrendingDown,
      tone: totalVariance < 0 ? "text-destructive" : "text-success",
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-6 py-10">
      <header className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Executive Overview</p>
          <h1 className="font-serif text-3xl mt-1">Portfolio Dashboard</h1>
        </div>
        <div className="flex items-center gap-3">
          <p className="text-xs text-muted-foreground">{rows.length} projects in view</p>
          <Select value={managerFilter} onValueChange={setManagerFilter}>
            <SelectTrigger className="w-[200px] h-9">
              <SelectValue placeholder="Filter by Manager" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Managers</SelectItem>
              <SelectItem value="__unassigned__">⚠️ Unassigned</SelectItem>
              {managerOptions.map((m) => (
                <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[180px] h-9">
              <SelectValue placeholder="Filter by Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Projects</SelectItem>
              <SelectItem value="planning">Planning</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="on_hold">On Hold</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
            </SelectContent>
          </Select>
          <ThemeToggle />
        </div>
      </header>

      {/* KPI cards */}
      <motion.div
        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}
        className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        {kpis.map((k) => (
          <Card key={k.label} className="bg-surface">
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs uppercase tracking-wide">{k.label}</span>
                <k.icon className="size-4" />
              </div>
              <div className={`mt-3 font-serif text-3xl tabular-nums ${k.tone}`}>
                {isLoading ? "—" : k.value}
              </div>
            </CardContent>
          </Card>
        ))}
      </motion.div>

      {/* Charts */}
      <section className="mt-8 grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Card className="lg:col-span-3 bg-surface">
          <CardHeader>
            <CardTitle className="text-sm">Budget vs Actual Spent</CardTitle>
          </CardHeader>
          <CardContent className="h-[320px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barData} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={11} />
                <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11}
                  tickFormatter={(v) => `฿${(v / 1000).toFixed(0)}k`} />
                <Tooltip
                  contentStyle={{
                    background: "hsl(var(--popover))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                  formatter={(v: number) => fmt(v)}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Budget" fill="#6366f1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Spent" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2 bg-surface">
          <CardHeader>
            <CardTitle className="text-sm">Planned vs Unplanned Costs</CardTitle>
          </CardHeader>
          <CardContent className="h-[320px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Tooltip
                  contentStyle={{
                    background: "hsl(var(--popover))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                  formatter={(v: number) => fmt(v)}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={60} outerRadius={100} paddingAngle={2}>
                  <Cell key="cell-planned" fill="#3b82f6" stroke="#0f172a" strokeWidth={2} />
                  <Cell key="cell-unplanned" fill="#ef4444" stroke="#0f172a" strokeWidth={2} />
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </section>

      {/* Project Health Grid */}
      <Card className="mt-8 bg-surface">
        <CardHeader>
          <CardTitle className="text-sm">Project Health</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="max-h-[400px] overflow-y-auto relative">
            <Table>
              <TableHeader className="sticky top-0 bg-background z-10">
                <TableRow>
                  <TableHead>Project</TableHead>
                  <TableHead>Manager</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[220px]">Task Progress</TableHead>
                  <TableHead className="text-right">Budget</TableHead>
                  <TableHead className="text-right">Spent</TableHead>
                  <TableHead className="text-right">Variance</TableHead>
                </TableRow>
              </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const overrun = Number(r.total_spent) > Number(r.total_budget);
                const variance = Number(r.total_budget) - Number(r.total_spent);
                const pct = r.total_tasks > 0
                  ? Math.round((Number(r.completed_tasks) / Number(r.total_tasks)) * 100)
                  : 0;
                return (
                  <TableRow key={r.project_id}>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-2">
                        {r.project_name}
                        {overrun && (
                          <Badge variant="destructive" className="text-[10px]">Cost Overrun</Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <ManagerCell entry={managerMap[r.project_id]} />
                    </TableCell>
                    <TableCell>
                      <StatusPill status={r.project_status} />
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Progress value={pct} className="h-1.5 flex-1" />
                        <span className="text-xs text-muted-foreground tabular-nums w-20 text-right">
                          {r.completed_tasks}/{r.total_tasks} · {pct}%
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{fmt(Number(r.total_budget))}</TableCell>
                    <TableCell className={`text-right tabular-nums ${overrun ? "text-destructive font-medium" : ""}`}>
                      {fmt(Number(r.total_spent))}
                    </TableCell>
                    <TableCell className={`text-right tabular-nums font-medium ${variance < 0 ? "text-destructive" : "text-success"}`}>
                      {fmt(variance)}
                    </TableCell>
                  </TableRow>
                );
              })}
              {!isLoading && rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-sm text-muted-foreground py-10">
                    No projects to summarize yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, string> = {
    planning: "bg-muted text-muted-foreground",
    active: "bg-info/15 text-info",
    on_hold: "bg-warning/15 text-warning",
    completed: "bg-success/15 text-success",
    cancelled: "bg-destructive/15 text-destructive",
  };
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${map[status] ?? ""}`}>
      {status?.replace("_", " ")}
    </span>
  );
}

function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return (
    <Button
      variant="outline"
      size="icon"
      onClick={toggle}
      aria-label="Toggle theme"
      className="size-9"
    >
      {theme === "light" ? <Moon className="size-4" /> : <Sun className="size-4" />}
    </Button>
  );
}


function ManagerCell({
  entry,
}: {
  entry?: { manager_id: string | null; profile: { full_name: string | null; email: string | null; avatar_url: string | null } | null };
}) {
  if (!entry || !entry.manager_id) {
    return (
      <Badge variant="destructive" className="text-[10px]">
        ⚠️ Unassigned
      </Badge>
    );
  }
  const name = entry.profile?.full_name || entry.profile?.email || "Assigned";
  const initials = (name || "?")
    .split(/\s+/).map((s) => s[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
  return (
    <div className="flex items-center gap-2">
      <div className="size-6 rounded-full bg-muted text-[10px] font-medium flex items-center justify-center overflow-hidden">
        {entry.profile?.avatar_url ? (
          <img src={entry.profile.avatar_url} alt={name} className="size-full object-cover" />
        ) : (
          <span>{initials}</span>
        )}
      </div>
      <span className="text-xs">{name}</span>
    </div>
  );
}

