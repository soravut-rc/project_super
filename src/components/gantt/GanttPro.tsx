import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Gantt, ViewMode, type Task as GTask } from "gantt-task-react";
import "gantt-task-react/dist/index.css";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Link2, Trash2 } from "lucide-react";

type TaskRow = {
  id: string;
  title: string;
  start_date: string | null;
  end_date: string | null;
  parent_task_id: string | null;
  progress: number | null;
  sort_order: number | null;
};

type DepRow = {
  id: string;
  task_id: string;
  depends_on_task_id: string;
};

function parseDate(s: string): Date {
  return new Date(`${s}T00:00:00`);
}
function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function GanttPro({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const [view, setView] = useState<ViewMode>(ViewMode.Week);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const tasksQ = useQuery({
    queryKey: ["gantt-pro-tasks", projectId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tasks")
        .select("id, title, start_date, end_date, parent_task_id, progress, sort_order")
        .eq("project_id", projectId)
        .order("sort_order", { ascending: true, nullsFirst: false } as any);
      if (error) throw error;
      return (data ?? []) as TaskRow[];
    },
  });

  const depsQ = useQuery({
    queryKey: ["gantt-pro-deps", projectId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("task_dependencies")
        .select("id, task_id, depends_on_task_id");
      if (error) throw error;
      return (data ?? []) as DepRow[];
    },
  });

  const tasks = tasksQ.data ?? [];
  const deps = depsQ.data ?? [];

  // Build set of parent ids
  const parentIds = useMemo(() => {
    const s = new Set<string>();
    for (const t of tasks) if (t.parent_task_id) s.add(t.parent_task_id);
    return s;
  }, [tasks]);

  const { mapped, hiddenCount } = useMemo(() => {
    const depsByTask = new Map<string, string[]>();
    for (const d of deps) {
      const arr = depsByTask.get(d.task_id) ?? [];
      arr.push(d.depends_on_task_id);
      depsByTask.set(d.task_id, arr);
    }
    let hidden = 0;
    // Order: parents first then their children, preserving sort_order.
    const byParent = new Map<string | null, TaskRow[]>();
    for (const t of tasks) {
      const key = t.parent_task_id ?? null;
      const arr = byParent.get(key) ?? [];
      arr.push(t);
      byParent.set(key, arr);
    }
    const ordered: TaskRow[] = [];
    for (const top of byParent.get(null) ?? []) {
      ordered.push(top);
      for (const child of byParent.get(top.id) ?? []) ordered.push(child);
    }

    const out: GTask[] = [];
    for (const t of ordered) {
      if (!t.start_date || !t.end_date) {
        hidden++;
        continue;
      }
      const isParent = parentIds.has(t.id);
      out.push({
        id: t.id,
        name: t.title,
        start: parseDate(t.start_date),
        end: parseDate(t.end_date),
        progress: t.progress ?? 0,
        type: isParent ? "project" : "task",
        project: t.parent_task_id ?? undefined,
        dependencies: depsByTask.get(t.id),
        isDisabled: isParent, // parents are rolled up by DB trigger
      });
    }
    return { mapped: out, hiddenCount: hidden };
  }, [tasks, deps, parentIds]);

  const dateMut = useMutation({
    mutationFn: async (t: GTask) => {
      const { error } = await supabase
        .from("tasks")
        .update({ start_date: toISO(t.start), end_date: toISO(t.end) } as any)
        .eq("id", t.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["gantt-pro-tasks", projectId] });
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to update dates"),
  });

  const progressMut = useMutation({
    mutationFn: async (t: GTask) => {
      const { error } = await supabase
        .from("tasks")
        .update({ progress: Math.round(t.progress) } as any)
        .eq("id", t.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["gantt-pro-tasks", projectId] });
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to update progress"),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("tasks").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["gantt-pro-tasks", projectId] });
      qc.invalidateQueries({ queryKey: ["gantt-pro-deps", projectId] });
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to delete"),
  });

  const addDepMut = useMutation({
    mutationFn: async (vars: { task_id: string; depends_on_task_id: string }) => {
      const { error } = await supabase.from("task_dependencies").insert(vars as any);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["gantt-pro-deps", projectId] });
      toast.success("Dependency added");
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to add link"),
  });

  const removeDepMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("task_dependencies").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["gantt-pro-deps", projectId] });
      toast.success("Dependency removed");
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to remove link"),
  });

  const taskById = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  if (tasksQ.isLoading) {
    return <div className="text-sm text-muted-foreground">Loading timeline…</div>;
  }
  if (mapped.length === 0) {
    return (
      <div className="text-sm text-muted-foreground">
        No scheduled tasks yet. Add start and end dates to populate the timeline.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="flex gap-1">
          {[
            { v: ViewMode.Day, l: "Day" },
            { v: ViewMode.Week, l: "Week" },
            { v: ViewMode.Month, l: "Month" },
          ].map((o) => (
            <Button
              key={o.l}
              size="sm"
              variant={view === o.v ? "default" : "outline"}
              onClick={() => setView(o.v)}
            >
              {o.l}
            </Button>
          ))}
        </div>
        {hiddenCount > 0 && (
          <span className="text-xs text-muted-foreground">
            {hiddenCount} task{hiddenCount === 1 ? "" : "s"} hidden — set start/end dates to display.
          </span>
        )}
        <div className="ml-auto">
          <DependencyManager
            tasks={tasks}
            deps={deps}
            onAdd={(task_id, depends_on_task_id) =>
              addDepMut.mutate({ task_id, depends_on_task_id })
            }
            onRemove={(id) => removeDepMut.mutate(id)}
          />
        </div>
      </div>

      {mounted && (
        <div className="border rounded-md overflow-hidden bg-card">
          <Gantt
            tasks={mapped}
            viewMode={view}
            listCellWidth="180px"
            columnWidth={view === ViewMode.Month ? 240 : view === ViewMode.Week ? 140 : 60}
            onDateChange={(t) => {
              if (parentIds.has(t.id)) {
                toast.info("Parent dates roll up from sub-tasks");
                return false;
              }
              dateMut.mutate(t);
            }}
            onProgressChange={(t) => progressMut.mutate(t)}
            onDelete={(t) => {
              if (!confirm(`Delete "${t.name}"?`)) return false;
              deleteMut.mutate(t.id);
            }}
            onDoubleClick={(t) => {
              const row = taskById.get(t.id);
              if (row) toast.info(row.title);
            }}
          />
        </div>
      )}
    </div>
  );
}

function DependencyManager({
  tasks,
  deps,
  onAdd,
  onRemove,
}: {
  tasks: TaskRow[];
  deps: DepRow[];
  onAdd: (task_id: string, depends_on_task_id: string) => void;
  onRemove: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [taskId, setTaskId] = useState<string>("");
  const [predId, setPredId] = useState<string>("");

  const byId = new Map(tasks.map((t) => [t.id, t]));
  const taskDeps = deps.filter((d) => d.task_id === taskId);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline">
          <Link2 className="size-3.5 mr-1" /> Links
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-96 space-y-3" align="end">
        <div className="text-sm font-medium">Manage dependencies</div>
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">Task</label>
          <select
            className="w-full border rounded px-2 py-1.5 text-sm bg-background"
            value={taskId}
            onChange={(e) => setTaskId(e.target.value)}
          >
            <option value="">Select a task…</option>
            {tasks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </div>
        {taskId && (
          <>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">
                Add predecessor (Finish → Start)
              </label>
              <div className="flex gap-2">
                <select
                  className="flex-1 border rounded px-2 py-1.5 text-sm bg-background"
                  value={predId}
                  onChange={(e) => setPredId(e.target.value)}
                >
                  <option value="">Select predecessor…</option>
                  {tasks
                    .filter((t) => t.id !== taskId)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                </select>
                <Button
                  size="sm"
                  disabled={!predId}
                  onClick={() => {
                    onAdd(taskId, predId);
                    setPredId("");
                  }}
                >
                  Add
                </Button>
              </div>
            </div>
            <div className="space-y-1">
              <div className="text-xs text-muted-foreground">Existing predecessors</div>
              {taskDeps.length === 0 ? (
                <div className="text-xs text-muted-foreground italic">None</div>
              ) : (
                <ul className="space-y-1">
                  {taskDeps.map((d) => (
                    <li
                      key={d.id}
                      className="flex items-center justify-between text-sm border rounded px-2 py-1"
                    >
                      <span>{byId.get(d.depends_on_task_id)?.title ?? "—"}</span>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => onRemove(d.id)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
