import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Log = {
  id: string;
  project_id: string;
  task_id: string | null;
  risk_id: string | null;
  issue_id: string | null;
  log_type: "Task" | "Risk" | "Issue";
  log_date: string;
  content: string;
  created_at: string | null;
};

function daysAgoISO(days: number) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function WeeklyReport({ projectId, projectName }: { projectId: string; projectName?: string }) {
  const [days, setDays] = useState(7);
  const since = useMemo(() => daysAgoISO(days - 1), [days]);
  const until = todayISO();

  const { data: logs = [], isLoading } = useQuery<Log[]>({
    queryKey: ["progress-logs", projectId, days],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("progress_logs")
        .select("id, project_id, task_id, risk_id, issue_id, log_type, log_date, content, created_at")
        .eq("project_id", projectId)
        .gte("log_date", since)
        .order("log_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Log[];
    },
  });

  const taskIds = useMemo(() => Array.from(new Set(logs.filter((l) => l.task_id).map((l) => l.task_id!))), [logs]);
  const riskIds = useMemo(() => Array.from(new Set(logs.filter((l) => l.risk_id).map((l) => l.risk_id!))), [logs]);
  const issueIds = useMemo(() => Array.from(new Set(logs.filter((l) => l.issue_id).map((l) => l.issue_id!))), [logs]);

  const { data: tasks = [] } = useQuery({
    queryKey: ["weekly-report-tasks", taskIds],
    enabled: taskIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("tasks").select("id, title").in("id", taskIds);
      if (error) throw error;
      return (data ?? []) as { id: string; title: string }[];
    },
  });
  const { data: risks = [] } = useQuery({
    queryKey: ["weekly-report-risks", riskIds],
    enabled: riskIds.length > 0,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("project_risks").select("id, title").in("id", riskIds);
      if (error) throw error;
      return (data ?? []) as { id: string; title: string }[];
    },
  });
  const { data: issues = [] } = useQuery({
    queryKey: ["weekly-report-issues", issueIds],
    enabled: issueIds.length > 0,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("project_issues").select("id, title").in("id", issueIds);
      if (error) throw error;
      return (data ?? []) as { id: string; title: string }[];
    },
  });

  const titleByTaskId = useMemo(() => Object.fromEntries(tasks.map((t) => [t.id, t.title])), [tasks]);
  const titleByRiskId = useMemo(() => Object.fromEntries(risks.map((r) => [r.id, r.title])), [risks]);
  const titleByIssueId = useMemo(() => Object.fromEntries(issues.map((i) => [i.id, i.title])), [issues]);

  function groupBy(filter: (l: Log) => string | null, titleMap: Record<string, string>) {
    const groups: Record<string, { title: string; logs: Log[] }> = {};
    for (const l of logs) {
      const key = filter(l);
      if (!key) continue;
      if (!groups[key]) groups[key] = { title: titleMap[key] ?? "(Unknown)", logs: [] };
      groups[key].logs.push(l);
    }
    return Object.values(groups).sort((a, b) => a.title.localeCompare(b.title));
  }

  const taskGroups = useMemo(
    () => groupBy((l) => (l.log_type === "Task" ? l.task_id : null), titleByTaskId),
    [logs, titleByTaskId],
  );
  const riskGroups = useMemo(
    () => groupBy((l) => (l.log_type === "Risk" ? l.risk_id : null), titleByRiskId),
    [logs, titleByRiskId],
  );
  const issueGroups = useMemo(
    () => groupBy((l) => (l.log_type === "Issue" ? l.issue_id : null), titleByIssueId),
    [logs, titleByIssueId],
  );

  function buildPlainText() {
    const lines: string[] = [];
    lines.push(`Weekly Report — ${projectName ?? "Project"}`);
    lines.push(`${since} → ${until}`);
    lines.push("");

    const section = (emoji: string, name: string, groups: { title: string; logs: Log[] }[]) => {
      lines.push(`${emoji} ${name}`);
      if (groups.length === 0) {
        lines.push("  (no updates)");
      } else {
        for (const g of groups) {
          lines.push(`• ${g.title}`);
          for (const l of g.logs) {
            lines.push(`    - ${l.log_date} ${l.content.replace(/\n+/g, " ")}`);
          }
        }
      }
      lines.push("");
    };

    section("📋", "Tasks Updates", taskGroups);
    section("⚠️", "Risks & Mitigation", riskGroups);
    section("🚩", "Issues & Resolutions", issueGroups);

    return lines.join("\n").trimEnd();
  }

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(buildPlainText());
      toast.success("Report copied to clipboard");
    } catch {
      toast.error("Could not access clipboard");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border bg-surface p-4">
        <div>
          <h2 className="font-serif text-xl">Weekly Report</h2>
          <p className="text-xs text-muted-foreground">
            {since} → {until} · {logs.length} log{logs.length === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={String(days)} onValueChange={(v) => setDays(Number(v))}>
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">Last 7 days</SelectItem>
              <SelectItem value="14">Last 14 days</SelectItem>
              <SelectItem value="30">Last 30 days</SelectItem>
            </SelectContent>
          </Select>
          <Button size="sm" onClick={copyReport}>
            <Copy className="size-3.5" /> Copy Report
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="text-sm text-muted-foreground italic">Loading…</div>
      ) : (
        <>
          <ReportSection emoji="📋" title="Tasks Updates" groups={taskGroups} accent="border-l-blue-500" />
          <ReportSection emoji="⚠️" title="Risks & Mitigation" groups={riskGroups} accent="border-l-amber-500" />
          <ReportSection emoji="🚩" title="Issues & Resolutions" groups={issueGroups} accent="border-l-red-500" />
        </>
      )}
    </div>
  );
}

function ReportSection({
  emoji,
  title,
  groups,
  accent,
}: {
  emoji: string;
  title: string;
  groups: { title: string; logs: Log[] }[];
  accent: string;
}) {
  return (
    <section className={`rounded-xl border bg-surface border-l-4 ${accent}`}>
      <div className="flex items-center justify-between px-5 py-3 border-b">
        <h3 className="text-base font-semibold">
          <span className="mr-2">{emoji}</span>
          {title}
        </h3>
        <span className="text-xs text-muted-foreground">
          {groups.length} item{groups.length === 1 ? "" : "s"}
        </span>
      </div>
      <div className="divide-y">
        {groups.length === 0 ? (
          <div className="px-5 py-4 text-sm text-muted-foreground italic">No updates this period.</div>
        ) : (
          groups.map((g, idx) => (
            <div key={idx} className="px-5 py-3">
              <div className="text-sm font-medium mb-1.5">{g.title}</div>
              <ul className="space-y-1 text-sm">
                {g.logs.map((l) => (
                  <li key={l.id} className="flex gap-2">
                    <span className="text-muted-foreground tabular-nums text-xs pt-0.5 shrink-0">{l.log_date}</span>
                    <span className="whitespace-pre-wrap">{l.content}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
