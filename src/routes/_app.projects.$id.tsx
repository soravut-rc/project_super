import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { ArrowLeft, Plus, GripVertical } from "lucide-react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  useDroppable,
  closestCorners,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import {
  TaskStatusBadge,
  PriorityBadge,
  ALL_PRIORITIES,
  TASK_STATUS,
  type TaskStatus,
  type Priority,
} from "@/lib/status";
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
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/projects/$id")({
  head: () => ({ meta: [{ title: "Project — Atelier PM" }] }),
  component: ProjectDetail,
});

const COLUMNS: TaskStatus[] = [
  "not_started",
  "in_progress",
  "blocked",
  "delayed",
  "completed",
];

const POSITION_STEP = 1000;

type Task = {
  id: string;
  project_id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: Priority;
  end_date: string | null;
  position: number;
  created_at: string;
};

function ProjectDetail() {
  const { id } = Route.useParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);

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

  const { data: tasks = [] } = useQuery<Task[]>({
    queryKey: ["tasks", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tasks")
        .select("id, project_id, title, description, status, priority, end_date, position, created_at")
        .eq("project_id", id)
        .order("status")
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Task[];
    },
  });

  const byColumn = useMemo(() => {
    const map: Record<TaskStatus, Task[]> = {
      not_started: [],
      in_progress: [],
      blocked: [],
      delayed: [],
      completed: [],
    };
    for (const t of tasks) map[t.status]?.push(t);
    for (const k of COLUMNS) {
      map[k].sort(
        (a, b) =>
          a.position - b.position ||
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
      );
    }
    return map;
  }, [tasks]);

  const activeTask = activeId ? tasks.find((t) => t.id === activeId) ?? null : null;

  const persist = useMutation({
    mutationFn: async (v: { taskId: string; status: TaskStatus; position: number }) => {
      const { error } = await supabase
        .from("tasks")
        .update({ status: v.status, position: v.position })
        .eq("id", v.taskId);
      if (error) throw error;
    },
    onError: (e: any) => {
      toast.error(e.message ?? "Could not move task");
      qc.invalidateQueries({ queryKey: ["tasks", id] });
    },
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function findColumn(taskId: string): TaskStatus | null {
    if ((COLUMNS as string[]).includes(taskId)) return taskId as TaskStatus;
    const t = tasks.find((x) => x.id === taskId);
    return t ? t.status : null;
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveId(null);
    const { active, over } = event;
    if (!over) return;
    const activeIdStr = String(active.id);
    const overIdStr = String(over.id);
    if (activeIdStr === overIdStr) return;

    const fromCol = findColumn(activeIdStr);
    const toCol = findColumn(overIdStr);
    if (!fromCol || !toCol) return;

    const sourceList = byColumn[fromCol];
    const movedTask = sourceList.find((t) => t.id === activeIdStr);
    if (!movedTask) return;

    // Build destination list (excluding moved task if same column)
    const destListWithout = byColumn[toCol].filter((t) => t.id !== activeIdStr);

    // Determine insertion index
    let insertIndex: number;
    if ((COLUMNS as string[]).includes(overIdStr)) {
      // Dropped on the column container itself → append
      insertIndex = destListWithout.length;
    } else {
      const overIndex = destListWithout.findIndex((t) => t.id === overIdStr);
      insertIndex = overIndex < 0 ? destListWithout.length : overIndex;
    }

    // Compute new sparse position
    const prev = destListWithout[insertIndex - 1];
    const next = destListWithout[insertIndex];
    let newPosition: number;
    if (!prev && !next) newPosition = POSITION_STEP;
    else if (!prev) newPosition = next!.position - POSITION_STEP;
    else if (!next) newPosition = prev.position + POSITION_STEP;
    else newPosition = (prev.position + next.position) / 2;

    // Optimistic cache update
    qc.setQueryData<Task[]>(["tasks", id], (prevTasks) =>
      (prevTasks ?? []).map((t) =>
        t.id === activeIdStr ? { ...t, status: toCol, position: newPosition } : t,
      ),
    );

    persist.mutate({ taskId: activeIdStr, status: toCol, position: newPosition });
  }

  function handleDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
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
        <Button size="sm" onClick={() => setAdding(true)}>
          <Plus className="size-3.5" /> Add task
        </Button>
      </header>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setActiveId(null)}
      >
        <div className="mt-8 grid grid-cols-2 md:grid-cols-5 gap-3">
          {COLUMNS.map((col) => (
            <KanbanColumn key={col} status={col} tasks={byColumn[col]} />
          ))}
        </div>
        <DragOverlay>
          {activeTask ? <TaskCardView task={activeTask} dragging /> : null}
        </DragOverlay>
      </DndContext>

      {user && (
        <AddTaskDialog
          open={adding}
          onOpenChange={setAdding}
          projectId={id}
          userId={user.id}
        />
      )}
    </div>
  );
}

function KanbanColumn({ status, tasks }: { status: TaskStatus; tasks: Task[] }) {
  const { setNodeRef, isOver } = useDroppable({
    id: status,
    data: { type: "column" },
  });


  return (
    <div
      ref={setNodeRef}
      className={cn(
        "rounded-xl border bg-surface-muted/40 min-h-[400px] flex flex-col transition-colors",
        isOver && "ring-2 ring-ring/40",
      )}
    >
      <div className="flex items-center justify-between px-3 py-2.5 border-b">
        <TaskStatusBadge status={status} />
        <span className="text-xs text-muted-foreground tabular-nums">{tasks.length}</span>
      </div>
      <SortableContext
        id={status}
        items={tasks.map((t) => t.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="p-2 space-y-2 flex-1">
          {tasks.length === 0 && (
            <div className="text-[11px] text-muted-foreground text-center py-6 italic">
              Drop tasks in {TASK_STATUS[status].label.toLowerCase()}
            </div>
          )}
          {tasks.map((t) => (
            <SortableTaskCard key={t.id} task={t} />
          ))}
        </div>
      </SortableContext>
    </div>
  );
}

function SortableTaskCard({ task }: { task: Task }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: task.id, data: { type: "task", status: task.status } });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(isDragging && "opacity-30")}
    >
      <TaskCardView task={task} handleProps={{ ...attributes, ...listeners }} />
    </div>
  );
}

function TaskCardView({
  task,
  handleProps,
  dragging,
}: {
  task: Task;
  handleProps?: Record<string, any>;
  dragging?: boolean;
}) {
  return (
    <div
      className={cn(
        "group rounded-lg border bg-card p-3 hover:shadow-sm",
        dragging && "shadow-lg ring-2 ring-ring/40 rotate-1",
      )}
    >
      <div className="flex items-start gap-1.5">
        <button
          type="button"
          {...handleProps}
          aria-label="Drag task"
          className="mt-0.5 text-muted-foreground/60 hover:text-muted-foreground cursor-grab active:cursor-grabbing touch-none"
        >
          <GripVertical className="size-3.5" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium leading-snug">{task.title}</div>
          {task.description && (
            <div className="mt-1 text-xs text-muted-foreground line-clamp-2">
              {task.description}
            </div>
          )}
          <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
            <PriorityBadge priority={task.priority} />
            {task.end_date && (
              <span>{new Date(task.end_date).toLocaleDateString()}</span>
            )}
          </div>
        </div>
      </div>
    </div>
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
