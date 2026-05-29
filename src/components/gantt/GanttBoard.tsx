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

type DateMove = {
  taskId: string;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
};

function toISODate(d: Date) {
  // local-date safe (no UTC shift)
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function GanttBoard({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const tasksKey = ["gantt-tasks", projectId] as const;
  const depsKey = ["gantt-deps", projectId] as const;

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

  const ganttTasks: GanttTask[] = useMemo(() => {
    const depMap = new Map<string, string[]>();
    for (const d of deps) {
      if (!depMap.has(d.task_id)) depMap.set(d.task_id, []);
      depMap.get(d.task_id)!.push(d.depends_on_task_id);
    }
    return tasks
      .filter((t) => t.start_date && t.end_date)
      .map<GanttTask>((t) => {
        const start = new Date(`${t.start_date}T00:00:00`);
        const end = new Date(`${t.end_date}T00:00:00`);
        return {
          id: t.id,
          name: t.title,
          start,
          end: end.getTime() <= start.getTime()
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
  }, [tasks, deps]);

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
    persistDates.mutate({
      taskId: task.id,
      start_date: toISODate(task.start),
      end_date: toISODate(task.end),
    });
  }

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

  return (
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
      />
    </div>
  );
}
