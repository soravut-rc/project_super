import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { ArrowLeft, CalendarIcon, Plus, Settings, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { format } from "date-fns";

import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { ALL_PRIORITIES } from "@/lib/status";
import { KanbanBoard, type KanbanTask, type TaskMove } from "@/components/kanban";
import { GanttBoard } from "@/components/gantt/GanttBoard";
import { CostSheet } from "@/components/costs/CostSheet";
import { RiskRegister } from "@/components/risks/RiskRegister";
import { IssueBoard } from "@/components/issues/IssueBoard";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { SubtaskChecklist } from "@/components/subtasks/SubtaskChecklist";
import { TaskFormDialog } from "@/components/tasks/TaskFormDialog";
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
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Slider } from "@/components/ui/slider";

export const Route = createFileRoute("/_app/projects/$id")({
  head: () => ({ meta: [{ title: "Project — Atelier PM" }] }),
  component: ProjectDetail,
});

function ProjectDetail() {
  const { id } = Route.useParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const { data: project } = useQuery({
    queryKey: ["project", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("projects")
        .select("*")
        .eq("id", id)
        .single();
      if (error) throw error;
      return data;
    },
  });

  const { data: rawTasks = [] } = useQuery<KanbanTask[]>({
    queryKey: ["tasks", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tasks")
        .select(
          "id, project_id, title, description, status, priority, start_date, end_date, actual_end_date, parent_task_id, progress, position, created_at, assignee",
        )
        .eq("project_id", id)
        .order("status")
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as KanbanTask[];
    },
  });

  const taskIds = useMemo(() => rawTasks.map((t) => t.id), [rawTasks]);

  const { data: subtaskCounts = {} } = useQuery<
    Record<string, { done: number; total: number }>
  >({
    queryKey: ["subtask-counts", id, taskIds],
    enabled: taskIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("subtasks")
        .select("task_id, is_completed")
        .in("task_id", taskIds);
      if (error) throw error;
      const map: Record<string, { done: number; total: number }> = {};
      for (const row of data ?? []) {
        const k = (row as any).task_id as string;
        if (!map[k]) map[k] = { done: 0, total: 0 };
        map[k].total += 1;
        if ((row as any).is_completed) map[k].done += 1;
      }
      return map;
    },
  });

  const tasks = useMemo<KanbanTask[]>(
    () =>
      rawTasks.map((t) => ({
        ...t,
        subtask_done: subtaskCounts[t.id]?.done ?? 0,
        subtask_total: subtaskCounts[t.id]?.total ?? 0,
      })),
    [rawTasks, subtaskCounts],
  );

  const selectedTask = useMemo(
    () => tasks.find((t) => t.id === selectedTaskId) ?? null,
    [tasks, selectedTaskId],
  );

  // Realtime: any insert/update/delete on this project's tasks invalidates the cache
  useEffect(() => {
    const channel = supabase
      .channel(`tasks:${id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "tasks",
          filter: `project_id=eq.${id}`,
        },
        () => {
          qc.invalidateQueries({ queryKey: ["tasks", id] });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [id, qc]);

  const persist = useMutation({
    mutationFn: async (v: TaskMove) => {
      const { error } = await supabase
        .from("tasks")
        .update({ status: v.status, position: v.position })
        .eq("id", v.taskId);
      if (error) throw error;
    },
    onMutate: async (v: TaskMove) => {
      // Cancel outgoing refetches so they don't overwrite our optimistic write
      await qc.cancelQueries({ queryKey: ["tasks", id] });

      // Snapshot current cache for rollback
      const previous = qc.getQueryData<KanbanTask[]>(["tasks", id]);

      // Optimistically patch the moved task — covers both reorder + cross-column
      qc.setQueryData<KanbanTask[]>(["tasks", id], (prev) =>
        (prev ?? []).map((t) =>
          t.id === v.taskId
            ? { ...t, status: v.status, position: v.position }
            : t,
        ),
      );

      return { previous };
    },
    onError: (e: any, _v, ctx) => {
      // Rollback on network error or RLS denial
      if (ctx?.previous) {
        qc.setQueryData(["tasks", id], ctx.previous);
      }
      toast.error(e?.message ?? "Could not move task");
    },
    // Success settles silently — cache already reflects the truth
  });

  function handleTaskMove(move: TaskMove) {
    persist.mutate(move);
  }

  return (
    <div className="max-w-7xl mx-auto px-6 py-10">
      <Link
        to="/projects"
        className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-3" /> All projects
      </Link>
      <header className="mt-3 flex items-end justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="font-mono">{project?.code}</span>
            {project?.customer && <span>· {project.customer}</span>}
          </div>
          <h1 className="font-serif text-3xl mt-1">{project?.name ?? "—"}</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setSettingsOpen(true)}>
            <Settings className="size-3.5" /> Settings
          </Button>
          <Button size="sm" onClick={() => setAdding(true)}>
            <Plus className="size-3.5" /> Add task
          </Button>
        </div>
      </header>

      <div className="mt-8">
        <Tabs defaultValue="kanban">
          <TabsList>
            <TabsTrigger value="kanban">Kanban</TabsTrigger>
            <TabsTrigger value="gantt">Timeline</TabsTrigger>
            <TabsTrigger value="costs">Cost Sheet</TabsTrigger>
            <TabsTrigger value="risks">Risks</TabsTrigger>
            <TabsTrigger value="issues">Issues &amp; Defects</TabsTrigger>
          </TabsList>
          <TabsContent value="kanban" className="mt-4">
            <KanbanBoard
              tasks={tasks}
              onTaskMove={handleTaskMove}
              onTaskClick={(t) => setSelectedTaskId(t.id)}
            />
          </TabsContent>
          <TabsContent value="gantt" className="mt-4">
            <GanttBoard projectId={id} />
          </TabsContent>
          <TabsContent value="costs" className="mt-4">
            <CostSheet projectId={id} />
          </TabsContent>
          <TabsContent value="risks" className="mt-4">
            <RiskRegister projectId={id} />
          </TabsContent>
          <TabsContent value="issues" className="mt-4">
            <IssueBoard projectId={id} />
          </TabsContent>
        </Tabs>
      </div>

      {user && (
        <TaskFormDialog
          open={adding}
          onOpenChange={setAdding}
          mode="create"
          projectId={id}
          userId={user.id}
        />
      )}

      <TaskDetailDialog
        task={selectedTask}
        projectId={id}
        userId={user?.id ?? ""}
        open={!!selectedTask}
        onOpenChange={(o) => !o && setSelectedTaskId(null)}
      />

      <ProjectSettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        projectId={id}
        currentStatus={project?.status ?? "planning"}
        currentName={project?.name ?? ""}
        currentManagerId={(project as any)?.manager_id ?? null}
        currentStartDate={(project as any)?.start_date ?? null}
        currentEndDate={(project as any)?.end_date ?? null}
      />
    </div>
  );
}

const PROJECT_STATUSES: { value: string; label: string }[] = [
  { value: "planning", label: "Planning" },
  { value: "active", label: "In Progress" },
  { value: "on_hold", label: "On Hold" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

function ProjectSettingsDialog({
  open,
  onOpenChange,
  projectId,
  currentStatus,
  currentName,
  currentManagerId,
  currentStartDate,
  currentEndDate,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  projectId: string;
  currentStatus: string;
  currentName: string;
  currentManagerId: string | null;
  currentStartDate: string | null;
  currentEndDate: string | null;
}) {
  const qc = useQueryClient();
  const [status, setStatus] = useState(currentStatus);
  const [managerId, setManagerId] = useState<string>(currentManagerId ?? "__none__");
  const [startDate, setStartDate] = useState<Date | undefined>(currentStartDate ? new Date(`${currentStartDate}T00:00:00`) : undefined);
  const [endDate, setEndDate] = useState<Date | undefined>(currentEndDate ? new Date(`${currentEndDate}T00:00:00`) : undefined);

  useEffect(() => {
    setStatus(currentStatus);
    setManagerId(currentManagerId ?? "__none__");
    setStartDate(currentStartDate ? new Date(`${currentStartDate}T00:00:00`) : undefined);
    setEndDate(currentEndDate ? new Date(`${currentEndDate}T00:00:00`) : undefined);
  }, [currentStatus, currentManagerId, currentStartDate, currentEndDate, open]);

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

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("projects")
        .update({
          status: status as any,
          manager_id: managerId === "__none__" ? null : managerId,
          start_date: startDate ? toISODate(startDate) : null,
          end_date: endDate ? toISODate(endDate) : null,
        } as any)
        .eq("id", projectId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["project", projectId] });
      qc.invalidateQueries({ queryKey: ["projects"] });
      qc.invalidateQueries({ queryKey: ["project-summary-view"] });
      toast.success("Project updated");
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to update project"),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Project Settings</DialogTitle>
          <DialogDescription>{currentName}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">Status</label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PROJECT_STATUSES.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Project Manager</label>
            <Select value={managerId} onValueChange={setManagerId}>
              <SelectTrigger>
                <SelectValue placeholder="Select a manager" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">— Unassigned —</SelectItem>
                {profiles.map((p: any) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.full_name || p.email || p.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <label className="text-sm font-medium">Start date</label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className={cn("w-full justify-start text-left font-normal", !startDate && "text-muted-foreground")}>
                    <CalendarIcon className="mr-2 size-4" />
                    {startDate ? format(startDate, "PPP") : <span>Pick date</span>}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={startDate} onSelect={setStartDate} initialFocus className={cn("p-3 pointer-events-auto")} />
                </PopoverContent>
              </Popover>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">End date</label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className={cn("w-full justify-start text-left font-normal", !endDate && "text-muted-foreground")}>
                    <CalendarIcon className="mr-2 size-4" />
                    {endDate ? format(endDate, "PPP") : <span>Pick date</span>}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={endDate} onSelect={setEndDate} initialFocus className={cn("p-3 pointer-events-auto")} />
                </PopoverContent>
              </Popover>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function toISODate(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function TaskDatePicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | null;
  onChange: (next: string | null) => void;
}) {
  const date = value ? new Date(`${value}T00:00:00`) : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            className={cn(
              "justify-start text-left font-normal",
              !date && "text-muted-foreground",
            )}
          >
            <CalendarIcon className="mr-2 size-3.5" />
            {date ? format(date, "PPP") : <span>Pick a date</span>}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            selected={date}
            onSelect={(d) => onChange(d ? toISODate(d) : null)}
            initialFocus
            className={cn("p-3 pointer-events-auto")}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}

function TaskDetailDialog({
  task,
  projectId,
  userId,
  open,
  onOpenChange,
}: {
  task: KanbanTask | null;
  projectId: string;
  userId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const qc = useQueryClient();
  const tasksKey = ["tasks", projectId] as const;
  const ganttKey = ["gantt-tasks", projectId] as const;
  const [editing, setEditing] = useState(false);
  const [addingChild, setAddingChild] = useState(false);

  const { data: childTasks = [] } = useQuery<
    Array<{
      id: string;
      title: string;
      start_date: string | null;
      end_date: string | null;
      actual_end_date: string | null;
      status: string;
    }>
  >({
    queryKey: ["child-tasks", task?.id ?? "none"],
    enabled: !!task?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tasks")
        .select("id, title, start_date, end_date, actual_end_date, status")
        .eq("parent_task_id", task!.id)
        .order("position", { ascending: true });
      if (error) throw error;
      return (data ?? []) as any;
    },
  });


  const updateDates = useMutation({
    mutationFn: async (v: {
      taskId: string;
      start_date: string | null;
      end_date: string | null;
      actual_end_date?: string | null;
    }) => {
      const { error } = await supabase
        .from("tasks")
        .update({
          start_date: v.start_date,
          end_date: v.end_date,
          ...(v.actual_end_date !== undefined
            ? { actual_end_date: v.actual_end_date }
            : {}),
        } as any)
        .eq("id", v.taskId);
      if (error) throw error;
    },
    onMutate: async (v) => {
      await Promise.all([
        qc.cancelQueries({ queryKey: tasksKey }),
        qc.cancelQueries({ queryKey: ganttKey }),
      ]);
      const prevTasks = qc.getQueryData<KanbanTask[]>(tasksKey);
      const prevGantt = qc.getQueryData<any[]>(ganttKey);
      const patch = (t: any) =>
        t.id === v.taskId
          ? {
              ...t,
              start_date: v.start_date,
              end_date: v.end_date,
              ...(v.actual_end_date !== undefined
                ? { actual_end_date: v.actual_end_date }
                : {}),
            }
          : t;
      qc.setQueryData<KanbanTask[]>(tasksKey, (prev) => (prev ?? []).map(patch));
      qc.setQueryData<any[]>(ganttKey, (prev) => (prev ?? []).map(patch));
      return { prevTasks, prevGantt };
    },
    onError: (e: any, _v, ctx) => {
      if (ctx?.prevTasks) qc.setQueryData(tasksKey, ctx.prevTasks);
      if (ctx?.prevGantt) qc.setQueryData(ganttKey, ctx.prevGantt);
      toast.error(e?.message ?? "Could not update dates");
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: tasksKey });
      qc.invalidateQueries({ queryKey: ganttKey });
    },
  });

  const updateProgress = useMutation({
    mutationFn: async (v: { taskId: string; progress: number }) => {
      const { error } = await supabase
        .from("tasks")
        .update({ progress: v.progress })
        .eq("id", v.taskId);
      if (error) throw error;
    },
    onMutate: async (v) => {
      await Promise.all([
        qc.cancelQueries({ queryKey: tasksKey }),
        qc.cancelQueries({ queryKey: ganttKey }),
      ]);
      const prevTasks = qc.getQueryData<KanbanTask[]>(tasksKey);
      const prevGantt = qc.getQueryData<any[]>(ganttKey);
      qc.setQueryData<KanbanTask[]>(tasksKey, (prev) =>
        (prev ?? []).map((t) =>
          t.id === v.taskId ? { ...t, progress: v.progress } : t,
        ),
      );
      qc.setQueryData<any[]>(ganttKey, (prev) =>
        (prev ?? []).map((t) =>
          t.id === v.taskId ? { ...t, progress: v.progress } : t,
        ),
      );
      return { prevTasks, prevGantt };
    },
    onError: (e: any, _v, ctx) => {
      if (ctx?.prevTasks) qc.setQueryData(tasksKey, ctx.prevTasks);
      if (ctx?.prevGantt) qc.setQueryData(ganttKey, ctx.prevGantt);
      toast.error(e?.message ?? "Could not update progress");
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: tasksKey });
      qc.invalidateQueries({ queryKey: ganttKey });
    },
  });

  const deleteTask = useMutation({
    mutationFn: async (taskId: string) => {
      const { error } = await supabase.from("tasks").delete().eq("id", taskId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Task deleted");
      onOpenChange(false);
      qc.invalidateQueries({ queryKey: tasksKey });
      qc.invalidateQueries({ queryKey: ganttKey });
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not delete task"),
  });

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          {task && (
            <>
              <DialogHeader>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <DialogTitle className="font-serif text-xl">
                      {task.title}
                    </DialogTitle>
                    {task.description && (
                      <DialogDescription>{task.description}</DialogDescription>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setEditing(true)}
                  >
                    Edit
                  </Button>
                </div>
              </DialogHeader>
              <div className="grid grid-cols-3 gap-3 pt-2">
                <TaskDatePicker
                  label="Start date"
                  value={task.start_date}
                  onChange={(d) =>
                    updateDates.mutate({
                      taskId: task.id,
                      start_date: d,
                      end_date: task.end_date,
                      actual_end_date: (task as any).actual_end_date ?? null,
                    })
                  }
                />
                <TaskDatePicker
                  label="End date"
                  value={task.end_date}
                  onChange={(d) =>
                    updateDates.mutate({
                      taskId: task.id,
                      start_date: task.start_date,
                      end_date: d,
                      actual_end_date: (task as any).actual_end_date ?? null,
                    })
                  }
                />
                <TaskDatePicker
                  label="Actual finish"
                  value={(task as any).actual_end_date ?? null}
                  onChange={(d) =>
                    updateDates.mutate({
                      taskId: task.id,
                      start_date: task.start_date,
                      end_date: task.end_date,
                      actual_end_date: d,
                    })
                  }
                />
              </div>
              <div className="pt-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs text-muted-foreground">Progress</span>
                  <span className="text-xs font-medium tabular-nums">
                    {task.progress ?? 0}%
                  </span>
                </div>
                <Slider
                  value={[task.progress ?? 0]}
                  min={0}
                  max={100}
                  step={5}
                  onValueChange={(v) =>
                    qc.setQueryData<KanbanTask[]>(tasksKey, (prev) =>
                      (prev ?? []).map((t) =>
                        t.id === task.id ? { ...t, progress: v[0] } : t,
                      ),
                    )
                  }
                  onValueCommit={(v) =>
                    updateProgress.mutate({ taskId: task.id, progress: v[0] })
                  }
                />
              </div>

              {/* Sub-tasks (full child tasks with date fields) */}
              <div className="pt-3 border-t">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-medium">Sub-tasks</h3>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setAddingChild(true)}
                  >
                    <Plus className="size-3.5" /> Add sub-task
                  </Button>
                </div>
                {childTasks.length === 0 ? (
                  <div className="text-xs text-muted-foreground italic">
                    No sub-tasks yet.
                  </div>
                ) : (
                  <ul className="space-y-1">
                    {childTasks.map((c) => (
                      <li
                        key={c.id}
                        className="flex items-center justify-between rounded-md border px-2 py-1.5 text-xs"
                      >
                        <span className="truncate font-medium">{c.title}</span>
                        <span className="text-muted-foreground tabular-nums shrink-0">
                          {c.start_date ?? "—"} → {c.end_date ?? "—"}
                          {c.actual_end_date && (
                            <span className="ml-2 text-emerald-600 dark:text-emerald-400">
                              ✓ {c.actual_end_date}
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="pt-2">
                <SubtaskChecklist taskId={task.id} />
              </div>
              <div className="pt-4 mt-2 border-t flex justify-end">
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-destructive border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" /> Delete task
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Delete this task?</AlertDialogTitle>
                      <AlertDialogDescription>
                        Are you sure you want to delete this task? All associated
                        subtasks will be permanently removed.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        onClick={() => deleteTask.mutate(task.id)}
                      >
                        Delete
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit task — unified form */}
      {task && (
        <TaskFormDialog
          open={editing}
          onOpenChange={setEditing}
          mode="edit"
          projectId={projectId}
          userId={userId}
          defaults={{
            id: task.id,
            title: task.title,
            description: task.description ?? "",
            priority: task.priority,
            start_date: task.start_date ?? "",
            end_date: task.end_date ?? "",
            actual_end_date: (task as any).actual_end_date ?? "",
          }}
        />
      )}

      {/* Add sub-task — same form, inherits parent dates */}
      {task && (
        <TaskFormDialog
          open={addingChild}
          onOpenChange={setAddingChild}
          mode="create"
          projectId={projectId}
          userId={userId}
          parentTaskId={task.id}
          defaults={{
            start_date: task.start_date ?? "",
            end_date: task.end_date ?? "",
          }}
        />
      )}
    </>
  );
}




const taskSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(160),
  description: z.string().trim().max(2000).optional().or(z.literal("")),
  priority: z.enum(["low", "medium", "high", "critical"]),
  end_date: z.string().optional().or(z.literal("")),
});

type TaskForm = z.infer<typeof taskSchema>;

function AddTaskDialog({
  open,
  onOpenChange,
  projectId,
  userId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  userId: string;
}) {
  const qc = useQueryClient();
  const form = useForm<TaskForm>({
    resolver: zodResolver(taskSchema),
    defaultValues: { title: "", description: "", priority: "medium", end_date: "" },
  });

  const create = useMutation({
    mutationFn: async (v: TaskForm) => {
      const { error } = await supabase.from("tasks").insert({
        project_id: projectId,
        title: v.title,
        description: v.description || null,
        priority: v.priority,
        end_date: v.end_date || null,
        assignee: userId,
        created_by: userId,
      } as any);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks", projectId] });
      toast.success("Task added");
      form.reset();
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to add task"),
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
          <DialogTitle className="font-serif text-xl">New task</DialogTitle>
          <DialogDescription>Add a task to this project.</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit((v) => create.mutate(v))}
            className="space-y-4"
          >
            <FormField
              control={form.control}
              name="title"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Title</FormLabel>
                  <FormControl>
                    <Input placeholder="Task title" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Description</FormLabel>
                  <FormControl>
                    <Textarea rows={3} placeholder="Optional" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="priority"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Priority</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select priority" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {ALL_PRIORITIES.map((p) => (
                          <SelectItem key={p} value={p} className="capitalize">
                            {p}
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
                name="end_date"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Due date</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Adding…" : "Add task"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
