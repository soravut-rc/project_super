import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Gantt, Task as GanttTask, ViewMode } from "gantt-task-react";
import "gantt-task-react/dist/index.css";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";

type DbTask = {
  id: string;
  project_id: string;
  title: string;
  status: string;
  progress: number | null;
  start_date: string | null;
  end_date: string | null;
};

type Dep = { task_id: string; depends_on_task_id: string };

type DbIssue = {
  id: string;
  title: string;
  severity: string;
  status: string;
  due_date: string | null;
  assignee_id: string | null;
};

type DbRisk = {
  id: string;
  title: string;
  category: string | null;
  probability: number;
  impact: number;
  status: string;
  due_date: string | null;
  owner_id: string | null;
  mitigation_plan: string | null;
};

type Profile = { id: string; full_name: string | null; email: string | null };

type DateMove = {
  taskId: string;
  start_date: string;
  end_date: string;
};

function toISODate(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const ISSUE_PREFIX = "issue::";
const RISK_PREFIX = "risk::";

const SEVERITY_COLOR: Record<string, string> = {
  Blocker: "#7f1d1d",
  High: "#dc2626",
  Medium: "#f59e0b",
  Low: "#0ea5e9",
};

function riskSeverity(score: number): { label: string; color: string } {
  if (score >= 15) return { label: "Critical", color: "#dc2626" };
  if (score >= 10) return { label: "High", color: "#ea580c" };
  if (score >= 5) return { label: "Medium", color: "#f59e0b" };
  return { label: "Low", color: "#16a34a" };
}

export function GanttBoard({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const tasksKey = ["gantt-tasks", projectId] as const;
  const depsKey = ["gantt-deps", projectId] as const;
  const issuesKey = ["gantt-issues", projectId] as const;
  const risksKey = ["gantt-risks", projectId] as const;

  const { data: tasks = [], isLoading } = useQuery<DbTask[]>({
    queryKey: tasksKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tasks")
        .select("id, project_id, title, status, progress, start_date, end_date")
        .eq("project_id", projectId)
        .order("start_date", { ascending: true, nullsFirst: false });
      if (error) throw error;
      return (data ?? []) as DbTask[];
    },
  });

  const taskIds = useMemo(() => tasks.map((t) => t.id), [tasks]);

  const { data: deps = [] } = useQuery<Dep[]>({
    queryKey: depsKey,
    enabled: taskIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("task_dependencies")
        .select("task_id, depends_on_task_id")
        .in("task_id", taskIds);
      if (error) throw error;
      return (data ?? []) as Dep[];
    },
  });

  const { data: issues = [] } = useQuery<DbIssue[]>({
    queryKey: issuesKey,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("project_issues")
        .select("id, title, severity, status, due_date, assignee_id")
        .eq("project_id", projectId)
        .neq("status", "Closed");
      if (error) throw error;
      return (data ?? []) as DbIssue[];
    },
  });

  const { data: risks = [] } = useQuery<DbRisk[]>({
    queryKey: risksKey,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("project_risks")
        .select("id, title, category, probability, impact, status, due_date, owner_id, mitigation_plan")
        .eq("project_id", projectId)
        .in("status", ["Open", "Mitigating"]);
      if (error) throw error;
      return ((data ?? []) as DbRisk[]).filter(
        (r) => (r.probability ?? 0) * (r.impact ?? 0) >= 5,
      );
    },
  });

  const peopleIds = useMemo(
    () =>
      Array.from(
        new Set([
          ...issues.map((i) => i.assignee_id),
          ...risks.map((r) => r.owner_id),
        ].filter(Boolean)),
      ) as string[],
    [issues, risks],
  );

  const { data: profiles = [] } = useQuery<Profile[]>({
    queryKey: ["gantt-people", projectId, peopleIds],
    enabled: peopleIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email")
        .in("id", peopleIds);
      if (error) throw error;
      return (data ?? []) as Profile[];
    },
  });

  const profileById = useMemo(() => {
    const m = new Map<string, Profile>();
    for (const p of profiles) m.set(p.id, p);
    return m;
  }, [profiles]);

  const ganttTasks: GanttTask[] = useMemo(() => {
    const depMap = new Map<string, string[]>();
    for (const d of deps) {
      if (!depMap.has(d.task_id)) depMap.set(d.task_id, []);
      depMap.get(d.task_id)!.push(d.depends_on_task_id);
    }
    const taskRows = tasks
      .filter((t) => t.start_date && t.end_date)
      .map<GanttTask>((t) => {
        const start = new Date(`${t.start_date}T00:00:00`);
        const end = new Date(`${t.end_date}T00:00:00`);
        return {
          id: t.id,
          name: t.title,
          start,
          end:
            end.getTime() <= start.getTime()
              ? new Date(start.getTime() + 24 * 60 * 60 * 1000)
              : end,
          type: "task",
          progress: t.progress ?? 0,
          dependencies: depMap.get(t.id) ?? [],
          isDisabled: false,
          styles: {
            progressColor: "hsl(var(--primary))",
            progressSelectedColor: "hsl(var(--primary))",
          },
        };
      });

    const issueRows = issues
      .filter((i) => i.due_date)
      .map<GanttTask>((i) => {
        const d = new Date(`${i.due_date}T00:00:00`);
        const color = SEVERITY_COLOR[i.severity] ?? "#dc2626";
        return {
          id: `${ISSUE_PREFIX}${i.id}`,
          name: `🚩 ${i.title}`,
          start: d,
          end: d,
          type: "milestone",
          progress: 0,
          isDisabled: true,
          styles: {
            backgroundColor: color,
            backgroundSelectedColor: color,
            progressColor: color,
            progressSelectedColor: color,
          },
        };
      });

    const riskRows = risks
      .filter((r) => r.due_date)
      .map<GanttTask>((r) => {
        const d = new Date(`${r.due_date}T00:00:00`);
        const sev = riskSeverity((r.probability ?? 0) * (r.impact ?? 0));
        return {
          id: `${RISK_PREFIX}${r.id}`,
          name: `⚠️ ${r.title}`,
          start: d,
          end: d,
          type: "milestone",
          progress: 0,
          isDisabled: true,
          styles: {
            backgroundColor: sev.color,
            backgroundSelectedColor: sev.color,
            progressColor: sev.color,
            progressSelectedColor: sev.color,
          },
        };
      });

    return [...taskRows, ...issueRows, ...riskRows];
  }, [tasks, deps, issues, risks]);

  const persistDates = useMutation({
    mutationFn: async (v: DateMove) => {
      const { error } = await supabase
        .from("tasks")
        .update({ start_date: v.start_date, end_date: v.end_date })
        .eq("id", v.taskId);
      if (error) throw error;
    },
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: tasksKey });
      const previous = qc.getQueryData<DbTask[]>(tasksKey);
      qc.setQueryData<DbTask[]>(tasksKey, (prev) =>
        (prev ?? []).map((t) =>
          t.id === v.taskId
            ? { ...t, start_date: v.start_date, end_date: v.end_date }
            : t,
        ),
      );
      return { previous };
    },
    onError: (e: any, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(tasksKey, ctx.previous);
      toast.error(e?.message ?? "Could not move task");
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["tasks", projectId] });
    },
  });

  function handleDateChange(task: GanttTask) {
    if (task.id.startsWith(ISSUE_PREFIX) || task.id.startsWith(RISK_PREFIX)) return;
    persistDates.mutate({
      taskId: task.id,
      start_date: toISODate(task.start),
      end_date: toISODate(task.end),
    });
  }

  const issueById = useMemo(() => {
    const m = new Map<string, DbIssue>();
    for (const i of issues) m.set(i.id, i);
    return m;
  }, [issues]);

  const riskById = useMemo(() => {
    const m = new Map<string, DbRisk>();
    for (const r of risks) m.set(r.id, r);
    return m;
  }, [risks]);


  if (isLoading) {
    return (
      <div className="text-sm text-muted-foreground py-10 text-center">
        Loading timeline…
      </div>
    );
  }

  if (ganttTasks.length === 0) {
    return (
      <div className="rounded-xl border bg-surface-muted/40 py-16 text-center text-sm text-muted-foreground">
        No tasks have both a start and end date yet.
        <div className="mt-1 text-xs">
          Add dates to a task to see it on the timeline.
        </div>
      </div>
    );
  }

  const TooltipContent = ({ task }: { task: GanttTask; fontSize: string; fontFamily: string }) => {
    if (task.id.startsWith(ISSUE_PREFIX)) {
      const issue = issueById.get(task.id.slice(ISSUE_PREFIX.length));
      if (!issue) return null;
      const assignee = issue.assignee_id ? profileById.get(issue.assignee_id) : null;
      const assigneeName = assignee?.full_name || assignee?.email || "Unassigned";
      return (
        <div className="rounded-md border bg-popover text-popover-foreground px-3 py-2 text-xs shadow-md max-w-xs">
          <div className="text-[10px] font-bold tracking-wider text-red-600">ISSUE</div>
          <div className="font-semibold flex items-center gap-1.5">
            <span>🚩</span>
            <span>{issue.title}</span>
          </div>
          <div className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-[11px]">
            <span className="text-muted-foreground">Severity</span>
            <span style={{ color: SEVERITY_COLOR[issue.severity] ?? "#dc2626" }}>
              {issue.severity}
            </span>
            <span className="text-muted-foreground">Status</span>
            <span>{issue.status}</span>
            <span className="text-muted-foreground">Due</span>
            <span>{issue.due_date}</span>
            <span className="text-muted-foreground">Assignee</span>
            <span>{assigneeName}</span>
          </div>
        </div>
      );
    }
    if (task.id.startsWith(RISK_PREFIX)) {
      const risk = riskById.get(task.id.slice(RISK_PREFIX.length));
      if (!risk) return null;
      const score = (risk.probability ?? 0) * (risk.impact ?? 0);
      const sev = riskSeverity(score);
      const owner = risk.owner_id ? profileById.get(risk.owner_id) : null;
      const ownerName = owner?.full_name || owner?.email || "Unassigned";
      const plan = risk.mitigation_plan ?? "";
      const planSummary = plan.length > 140 ? `${plan.slice(0, 140)}…` : plan;
      return (
        <div className="rounded-md border bg-popover text-popover-foreground px-3 py-2 text-xs shadow-md max-w-xs">
          <div className="text-[10px] font-bold tracking-wider" style={{ color: sev.color }}>
            RISK
          </div>
          <div className="font-semibold flex items-center gap-1.5">
            <span>⚠️</span>
            <span>{risk.title}</span>
          </div>
          <div className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-[11px]">
            <span className="text-muted-foreground">Score</span>
            <span>
              <span
                className="inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold text-white"
                style={{ backgroundColor: sev.color }}
              >
                {sev.label} · {score}
              </span>
              <span className="ml-1.5 text-muted-foreground">
                (P{risk.probability} × I{risk.impact})
              </span>
            </span>
            <span className="text-muted-foreground">Status</span>
            <span>{risk.status}</span>
            <span className="text-muted-foreground">Due</span>
            <span>{risk.due_date}</span>
            <span className="text-muted-foreground">Owner</span>
            <span>{ownerName}</span>
            {planSummary && (
              <>
                <span className="text-muted-foreground">Mitigation</span>
                <span className="whitespace-pre-wrap">{planSummary}</span>
              </>
            )}
          </div>
        </div>
      );
    }
    return (
      <div className="rounded-md border bg-popover text-popover-foreground px-3 py-2 text-xs shadow-md">
        <div className="font-semibold">{task.name}</div>
        <div className="text-[11px] text-muted-foreground mt-0.5">
          {toISODate(task.start)} → {toISODate(task.end)}
        </div>
        <div className="text-[11px] mt-0.5">Progress: {task.progress}%</div>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4 text-xs text-muted-foreground">
        <div className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-6 rounded-sm bg-primary/70" />
          <span>Task</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span
            className="inline-block size-2.5 rotate-45"
            style={{ backgroundColor: "#dc2626" }}
          />
          <span>Open issue 🚩</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span
            className="inline-block size-2.5 rotate-45"
            style={{ backgroundColor: "#f59e0b" }}
          />
          <span>Active risk ⚠️</span>
        </div>
      </div>
      <div className="rounded-xl border bg-card overflow-x-auto">
        <Gantt
          tasks={ganttTasks}
          viewMode={ViewMode.Week}
          onDateChange={handleDateChange}
          listCellWidth=""
          columnWidth={60}
          barCornerRadius={4}
          rowHeight={40}
          fontFamily="inherit"
          fontSize="12"
          TooltipContent={TooltipContent}
        />
      </div>
    </div>
  );
}
