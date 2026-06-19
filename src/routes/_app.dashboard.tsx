import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { MultiSelect } from "@/components/ui/multi-select";
import { Button } from "@/components/ui/button";
import {
  Bar, CartesianGrid, ComposedChart, Legend, Line, RadialBar, RadialBarChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis, PolarAngleAxis,
} from "recharts";
import {
  Wallet, TrendingUp, AlertTriangle, ShieldAlert, Activity, Gauge, Sun, Moon,
} from "lucide-react";
import { motion } from "framer-motion";
import { useTheme } from "@/hooks/use-theme";
import { formatCurrency } from "@/lib/format";

import { PortfolioRAGTable } from "@/components/dashboard/PortfolioRAGTable";
import { TopBlockers } from "@/components/dashboard/TopBlockers";
import { ProjectHealthMatrix } from "@/components/dashboard/ProjectHealthMatrix";
import { AIExecutiveSummary } from "@/components/dashboard/AIExecutiveSummary";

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

const fmt = (n: number) => formatCurrency(n);
const fmtCompact = (n: number) =>
  `฿${new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n || 0)}`;

const INACTIVE = new Set(["completed", "cancelled", "archived"]);

function Dashboard() {
  const { data: summary = [], isLoading } = useQuery({
    queryKey: ["project-summary-view"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("project_summary_view").select("*");
      if (error) throw error;
      return (data ?? []) as ProjectSummary[];
    },
  });

  const { data: projects = [] } = useQuery({
    queryKey: ["projects-dashboard-meta"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("projects")
        .select("id, name, start_date, end_date, status, manager_id");
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: risks = [] } = useQuery({
    queryKey: ["dashboard-risks"],
    queryFn: async () => {
      const { data, error } = await supabase.from("project_risks").select("id, project_id, status, probability, impact");
      if (error) throw error;
      return data ?? [];
    },
  });

  // Fetch recent progress logs (last 7 days)
  const since = new Date();
  since.setDate(since.getDate() - 7);
  const sinceISO = since.toISOString().split('T')[0];
  
  const { data: recentLogs = [] } = useQuery({
    queryKey: ["dashboard-progress-logs", sinceISO],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("progress_logs")
        .select("id, project_id, content, log_date, created_at")
        .gte("log_date", sinceISO)
        .order("log_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: tasks = [] } = useQuery({
    queryKey: ["tasks-dashboard"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("tasks")
        .select("id, name, project_id, end_date, status, priority")
        .neq("status", "completed");
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: managerMap = {} } = useQuery({
    queryKey: ["projects-managers"],
    queryFn: async () => {
      const ids = Array.from(new Set(projects.map((p: any) => p.manager_id).filter(Boolean))) as string[];
      let profilesById: Record<string, any> = {};
      if (ids.length > 0) {
        const { data: profs } = await supabase
          .from("profiles").select("id, full_name, email, avatar_url").in("id", ids);
        for (const p of profs ?? []) profilesById[(p as any).id] = p;
      }
      const map: Record<string, any> = {};
      for (const p of projects as any[]) {
        const mid = p.manager_id as string | null;
        map[p.id] = { manager_id: mid, profile: mid ? profilesById[mid] ?? null : null };
      }
      return map;
    },
    enabled: projects.length > 0,
  });

  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [managerFilter, setManagerFilter] = useState<string[]>([]);

  const projectById = useMemo(() => {
    const m: Record<string, any> = {};
    for (const p of projects as any[]) m[p.id] = p;
    return m;
  }, [projects]);

  const managerOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const pid of Object.keys(managerMap)) {
      const e = managerMap[pid];
      if (e?.manager_id) {
        const name = e.profile?.full_name || e.profile?.email || "Manager";
        if (!seen.has(e.manager_id)) seen.set(e.manager_id, name);
      }
    }
    return [
      { value: "__unassigned__", label: "⚠️ Unassigned" },
      ...Array.from(seen.entries()).map(([id, name]) => ({ value: id, label: name })),
    ];
  }, [managerMap]);

  const rows = useMemo(() => {
    return summary.filter((r) => {
      if (statusFilter.length && !statusFilter.includes(String(r.project_status ?? "").toLowerCase())) return false;
      if (managerFilter.length) {
        const mid = managerMap[r.project_id]?.manager_id ?? null;
        if (!managerFilter.includes(mid ?? "__unassigned__")) return false;
      }
      return true;
    });
  }, [summary, statusFilter, managerFilter, managerMap]);

  const activeRows = rows.filter((r) => !INACTIVE.has(String(r.project_status ?? "").toLowerCase()));

  // ---------- KPIs ----------
  const totalBudget = activeRows.reduce((s, r) => s + Number(r.total_budget || 0), 0);
  const totalSpent = activeRows.reduce((s, r) => s + Number(r.total_spent || 0), 0);
  const variance = totalBudget - totalSpent;

  const today = new Date();
  const projectsAtRisk = activeRows.filter((r) => {
    const p = projectById[r.project_id];
    const overdue = p?.end_date ? new Date(p.end_date) < today : false;
    const negVar = Number(r.total_budget || 0) - Number(r.total_spent || 0) < 0;
    return overdue || negVar;
  }).length;

  // ---------- EVM ----------
  // EV = Σ(budget × task completion %), PV = Σ(budget × elapsed schedule %), AC = totalSpent
  let EV = 0, PV = 0;
  for (const r of activeRows) {
    const budget = Number(r.total_budget || 0);
    const taskPct = r.total_tasks > 0 ? Number(r.completed_tasks) / Number(r.total_tasks) : 0;
    EV += budget * taskPct;
    const p = projectById[r.project_id];
    if (p?.start_date && p?.end_date) {
      const start = new Date(p.start_date).getTime();
      const end = new Date(p.end_date).getTime();
      const now = today.getTime();
      const elapsed = end > start ? Math.min(1, Math.max(0, (now - start) / (end - start))) : 0;
      PV += budget * elapsed;
    }
  }
  const AC = totalSpent;
  const CPI = AC > 0 ? EV / AC : 1;
  const SPI = PV > 0 ? EV / PV : 1;

  // ---------- S-Curve (mocked monthly cumulative) ----------
  const sCurve = useMemo(() => {
    const months = 8;
    const arr: { month: string; Planned: number; Actual: number }[] = [];
    // mock distribution: bell-ish weights
    const weights = [0.05, 0.08, 0.12, 0.16, 0.18, 0.16, 0.14, 0.11];
    let cumPlanned = 0;
    let cumActual = 0;
    const base = new Date(today.getFullYear(), today.getMonth() - 5, 1);
    for (let i = 0; i < months; i++) {
      const d = new Date(base.getFullYear(), base.getMonth() + i, 1);
      cumPlanned += totalBudget * weights[i];
      // actual only up to "current" month index (5 = present)
      if (i <= 5) cumActual += totalSpent * (weights[i] / weights.slice(0, 6).reduce((s, w) => s + w, 0));
      arr.push({
        month: d.toLocaleDateString("en", { month: "short", year: "2-digit" }),
        Planned: Math.round(cumPlanned),
        Actual: i <= 5 ? Math.round(cumActual) : 0,
      });
    }
    return arr;
  }, [totalBudget, totalSpent]);

  // ---------- Risk Exposure ----------
  // probability 1-5 → %, impact 1-5 → ฿ (mock ฿50,000 per impact point)
  const IMPACT_PER_POINT = 50_000;
  const visibleProjectIds = new Set(rows.map((r) => r.project_id));
  const riskExposure = (risks as any[])
    .filter((r) => visibleProjectIds.has(r.project_id) && r.status !== "closed")
    .reduce((s, r) => {
      const probPct = Number(r.probability || 0) / 5; // 0..1
      const impactValue = Number(r.impact || 0) * IMPACT_PER_POINT;
      return s + probPct * impactValue;
    }, 0);

  // ---------- New Executive Components Data ----------
  const latestLogByProject = useMemo(() => {
    const map: Record<string, any> = {};
    for (const log of recentLogs) {
      if (!map[log.project_id]) {
        map[log.project_id] = log;
      }
    }
    return map;
  }, [recentLogs]);

  const projectRAGs = useMemo(() => {
    return activeRows.map((r) => {
      const p = projectById[r.project_id];
      const budget = Number(r.total_budget || 0);
      const spent = Number(r.total_spent || 0);
      const progress = r.total_tasks > 0 ? (Number(r.completed_tasks) / Number(r.total_tasks)) * 100 : 0;
      
      const ev = budget * (progress / 100);
      const ac = spent;
      const cpi = ac > 0 ? ev / ac : 1;
      
      let pv = 0;
      if (p?.start_date && p?.end_date) {
        const start = new Date(p.start_date).getTime();
        const end = new Date(p.end_date).getTime();
        const now = today.getTime();
        const elapsed = end > start ? Math.min(1, Math.max(0, (now - start) / (end - start))) : 0;
        pv = budget * Math.max(0, Math.min(1, elapsed));
      }
      const spi = pv > 0 ? ev / pv : 1;
      
      const latestLog = latestLogByProject[r.project_id];

      return {
        id: r.project_id,
        name: r.project_name,
        managerName: managerMap[r.project_id]?.profile?.full_name,
        progress,
        budget,
        spent,
        spi,
        cpi,
        latestLog: latestLog ? { content: latestLog.content, date: latestLog.log_date } : null
      };
    });
  }, [activeRows, projectById, managerMap, latestLogByProject]);

  const projectTimelines = useMemo(() => {
    return activeRows.map((r) => {
      const p = projectById[r.project_id];
      const progress = r.total_tasks > 0 ? (Number(r.completed_tasks) / Number(r.total_tasks)) * 100 : 0;
      return {
        id: r.project_id,
        name: r.project_name,
        startDate: p?.start_date,
        endDate: p?.end_date,
        progress
      };
    }).filter(p => p.startDate && p.endDate);
  }, [activeRows, projectById]);

  const blockerTasks = useMemo(() => {
    // If we have no tasks from the DB (e.g. fresh workspace), let's mock a few for demonstration
    if (tasks.length === 0 && activeRows.length > 0) {
      const mockedDate1 = new Date(); mockedDate1.setDate(mockedDate1.getDate() - 3);
      const mockedDate2 = new Date(); mockedDate2.setDate(mockedDate2.getDate() - 1);
      const mockedDate3 = new Date(); mockedDate3.setDate(mockedDate3.getDate() + 2);
      return [
        { id: "m1", name: "Finalize Budget Approval", projectName: activeRows[0]?.project_name || "Project 1", endDate: mockedDate1.toISOString(), status: "blocked", priority: "critical" },
        { id: "m2", name: "Client Review Session", projectName: activeRows[Math.min(1, activeRows.length-1)]?.project_name || "Project 2", endDate: mockedDate2.toISOString(), status: "in_progress", priority: "high" },
        { id: "m3", name: "Security Audit", projectName: activeRows[0]?.project_name || "Project 1", endDate: mockedDate3.toISOString(), status: "todo", priority: "high" },
      ];
    }
    
    return tasks.map((t: any) => ({
      id: t.id,
      name: t.name,
      projectName: projectById[t.project_id]?.name || "Unknown Project",
      endDate: t.end_date,
      status: t.status,
      priority: t.priority
    })).filter((t: any) => t.endDate);
  }, [tasks, activeRows, projectById]);

  const portfolioPayload = useMemo(() => {
    return {
      totalBudget,
      totalSpent,
      cpi: CPI.toFixed(2),
      spi: SPI.toFixed(2),
      projects: projectRAGs,
      topBlockers: blockerTasks.slice(0, 5),
    };
  }, [totalBudget, totalSpent, CPI, SPI, projectRAGs, blockerTasks]);

  return (
    <div className="max-w-7xl mx-auto px-6 py-10">
      <header className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Executive Overview</p>
          <h1 className="font-serif text-3xl mt-1">Portfolio Dashboard</h1>
        </div>
        <div className="flex items-center gap-3">
          <p className="text-xs text-muted-foreground">{rows.length} projects in view</p>
          <MultiSelect
            label="Managers" placeholder="All Managers"
            value={managerFilter} onChange={setManagerFilter}
            options={managerOptions} width="w-[210px]"
          />
          <MultiSelect
            label="Statuses" placeholder="All Statuses"
            value={statusFilter} onChange={setStatusFilter}
            options={[
              { value: "planning", label: "Planning" },
              { value: "active", label: "Active" },
              { value: "on_hold", label: "On Hold" },
              { value: "completed", label: "Completed" },
              { value: "cancelled", label: "Cancelled" },
            ]} width="w-[190px]"
          />
          <ThemeToggle />
        </div>
      </header>

      {/* KPI Row */}
      <motion.div
        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}
        className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <KpiCard label="Total Portfolio Budget" value={fmt(totalBudget)} icon={Wallet} hint="Active projects · Estimate" />
        <KpiCard label="Total Spent (Actuals)" value={fmt(totalSpent)} icon={TrendingUp} hint="Active projects · Actual" />
        <KpiCard
          label="Overall Variance"
          value={fmt(variance)}
          icon={Activity}
          tone={variance < 0 ? "text-destructive" : "text-success"}
          hint={variance < 0 ? "Over budget" : "Under budget"}
        />
        <KpiCard
          label="Projects at Risk"
          value={String(projectsAtRisk)}
          icon={AlertTriangle}
          tone={projectsAtRisk > 0 ? "text-destructive" : "text-foreground"}
          hint="Overdue or negative variance"
        />
      </motion.div>

      {/* NEW EXECUTIVE COMMAND CENTER LAYOUT */}
      <div className="mt-8 space-y-8">
        {/* Top Full Width: AI Summary */}
        <AIExecutiveSummary portfolioData={portfolioPayload} />

        {/* Middle Row: Health Matrix & Top Blockers */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7">
            <ProjectHealthMatrix projects={projectRAGs} />
          </div>
          <div className="lg:col-span-5">
            <TopBlockers tasks={blockerTasks} />
          </div>
        </div>

        {/* Bottom Row: RAG Table & Risk Exposure Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-9">
            <PortfolioRAGTable projects={projectRAGs} />
          </div>
          <div className="lg:col-span-3">
            <Card className="bg-surface h-full">
              <CardHeader className="pb-2 border-b">
                <CardTitle className="text-sm flex items-center gap-2">
                  <ShieldAlert className="size-4 text-destructive" />
                  Financial Risk Exposure
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-6">
                <div className="font-serif text-3xl tabular-nums text-destructive">
                  {fmt(riskExposure)}
                </div>
                <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
                  Recommended contingency reserve against open risks.
                </p>
                <div className="mt-6 grid grid-cols-1 gap-2 text-xs">
                  <div className="flex justify-between rounded-md border border-border bg-background/40 p-2">
                    <span className="text-muted-foreground">Open risks</span>
                    <span className="font-medium">
                      {(risks as any[]).filter((r) => visibleProjectIds.has(r.project_id) && r.status !== "closed").length}
                    </span>
                  </div>
                  <div className="flex justify-between rounded-md border border-border bg-background/40 p-2">
                    <span className="text-muted-foreground">Per impact pt</span>
                    <span className="font-medium">{fmt(IMPACT_PER_POINT)}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  label, value, icon: Icon, hint, tone = "text-foreground",
}: { label: string; value: string; icon: any; hint?: string; tone?: string }) {
  return (
    <Card className="bg-surface">
      <CardContent className="p-5">
        <div className="flex items-center justify-between text-muted-foreground">
          <span className="text-xs uppercase tracking-wide">{label}</span>
          <Icon className="size-4" />
        </div>
        <div className={`mt-3 font-serif text-3xl tabular-nums ${tone}`}>{value}</div>
        {hint && <div className="mt-1 text-[11px] text-muted-foreground">{hint}</div>}
      </CardContent>
    </Card>
  );
}

function GaugeCard({ title, value, subtitle }: { title: string; value: number; subtitle: string }) {
  const safe = isFinite(value) ? value : 0;
  const clamped = Math.max(0, Math.min(2, safe));
  const isBad = safe < 1;
  const color = isBad ? "#ef4444" : "#10b981";
  const data = [{ name: title, value: clamped, fill: color }];
  return (
    <Card className="bg-surface">
      <CardHeader className="pb-1">
        <CardTitle className="text-sm">{title}</CardTitle>
      </CardHeader>
      <CardContent className="h-[210px] relative">
        <ResponsiveContainer width="100%" height="100%">
          <RadialBarChart
            innerRadius="70%" outerRadius="100%" data={data}
            startAngle={210} endAngle={-30}
          >
            <PolarAngleAxis type="number" domain={[0, 2]} angleAxisId={0} tick={false} />
            <RadialBar background={{ fill: "hsl(var(--muted))" }} dataKey="value" cornerRadius={8} />
          </RadialBarChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <div className="font-serif text-4xl tabular-nums" style={{ color }}>
            {safe.toFixed(2)}
          </div>
          <div className={`text-[11px] mt-1 ${isBad ? "text-destructive" : "text-success"}`}>{subtitle}</div>
        </div>
      </CardContent>
    </Card>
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
    <Button variant="outline" size="icon" onClick={toggle} aria-label="Toggle theme" className="size-9">
      {theme === "light" ? <Moon className="size-4" /> : <Sun className="size-4" />}
    </Button>
  );
}

function ManagerCell({ entry }: { entry?: { manager_id: string | null; profile: any } }) {
  if (!entry || !entry.manager_id) {
    return <Badge variant="destructive" className="text-[10px]">⚠️ Unassigned</Badge>;
  }
  const name = entry.profile?.full_name || entry.profile?.email || "Assigned";
  const initials = (name || "?").split(/\s+/).map((s: string) => s[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
  return (
    <div className="flex items-center gap-2">
      <div className="size-6 rounded-full bg-muted text-[10px] font-medium flex items-center justify-center overflow-hidden">
        {entry.profile?.avatar_url
          ? <img src={entry.profile.avatar_url} alt={name} className="size-full object-cover" />
          : <span>{initials}</span>}
      </div>
      <span className="text-xs">{name}</span>
    </div>
  );
}
