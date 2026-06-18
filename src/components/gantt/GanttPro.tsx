import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Gantt, ViewMode, type Task as GTask } from "gantt-task-react";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { GripVertical, Link2, Plus, Trash2 } from "lucide-react";

type TaskRow = {
  id: string;
  title: string;
  start_date: string | null;
  end_date: string | null;
  parent_task_id: string | null;
  progress: number | null;
  sort_order: number | null;
  actual_end_date: string | null;
};

function startOfWeekMon(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  const day = x.getDay(); // 0..6 (Sun..Sat)
  const diff = (day + 6) % 7; // back to Monday
  x.setDate(x.getDate() - diff);
  return x;
}
function startOfMonth(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(1);
  return x;
}
function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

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
const dateFmt = new Intl.DateTimeFormat(undefined, {
  day: "2-digit",
  month: "short",
});
function fmtDate(s: string | null): string {
  if (!s) return "—";
  try {
    return dateFmt.format(parseDate(s));
  } catch {
    return "—";
  }
}

const ROW_HEIGHT = 44;
const HEADER_HEIGHT = 50;
const WBS_WIDTH = 420;
const ROW_GRID = "grid-cols-[28px_minmax(0,1fr)_84px_84px]";

// Resolve a CSS custom property to an actual color string (oklch/hsl/etc).
function cssVar(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  if (!v) return fallback;
  // If it's a bare oklch/hsl triple, wrap it.
  if (/^[\d.\s%/-]+$/.test(v)) return `oklch(${v})`;
  return v;
}

export function GanttPro({
  projectId,
  onTaskClick,
  onAddTask,
}: {
  projectId: string;
  onTaskClick?: (taskId: string) => void;
  onAddTask?: () => void;
}) {
  const qc = useQueryClient();
  const [view, setView] = useState<ViewMode>(ViewMode.Week);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(1200);
  useLayoutEffect(() => {
    if (!containerRef.current) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      if (w > 0) setContainerWidth(w);
    });
    ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, []);

  // Resolve theme colors once per mount (re-runs if html class flips would need
  // an observer, but switching themes within the page is rare here).
  const themeColors = useMemo(() => {
    if (!mounted) {
      return {
        primary: "#3b82f6",
        primaryFg: "#ffffff",
        muted: "#94a3b8",
        mutedFg: "#1e293b",
      };
    }
    return {
      primary: cssVar("--primary", "#3b82f6"),
      primaryFg: cssVar("--primary-foreground", "#ffffff"),
      muted: cssVar("--muted-foreground", "#94a3b8"),
      mutedFg: cssVar("--foreground", "#1e293b"),
    };
  }, [mounted]);

  const tasksQ = useQuery({
    queryKey: ["gantt-pro-tasks", projectId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tasks")
        .select("id, title, start_date, end_date, parent_task_id, progress, sort_order, actual_end_date")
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

  const parentIds = useMemo(() => {
    const s = new Set<string>();
    for (const t of tasks) if (t.parent_task_id) s.add(t.parent_task_id);
    return s;
  }, [tasks]);

  const ordered = useMemo(() => {
    const byParent = new Map<string | null, TaskRow[]>();
    for (const t of tasks) {
      const key = t.parent_task_id ?? null;
      const arr = byParent.get(key) ?? [];
      arr.push(t);
      byParent.set(key, arr);
    }
    const out: TaskRow[] = [];
    for (const top of byParent.get(null) ?? []) {
      out.push(top);
      for (const child of byParent.get(top.id) ?? []) out.push(child);
    }
    return out;
  }, [tasks]);

  const { mapped, syntheticIds, actualMarkers } = useMemo(() => {
    const depsByTask = new Map<string, string[]>();
    for (const d of deps) {
      const arr = depsByTask.get(d.task_id) ?? [];
      arr.push(d.depends_on_task_id);
      depsByTask.set(d.task_id, arr);
    }
    const synthetic = new Set<string>();
    const markers: { id: string; date: Date; rowIndex: number }[] = [];
    const out: GTask[] = [];
    // Synthetic fallback window — RENDER ONLY, never persisted.
    const today0 = new Date();
    today0.setHours(0, 0, 0, 0);
    const fbStart = startOfWeekMon(today0);
    const fbEnd = addDays(fbStart, 4);

    for (const t of ordered) {
      const isParent = parentIds.has(t.id);
      const hasDates = !!(t.start_date && t.end_date);
      if (!hasDates) synthetic.add(t.id);

      const barColor = hasDates
        ? isParent
          ? themeColors.muted
          : themeColors.primary
        : "color-mix(in oklab, var(--muted-foreground) 25%, transparent)";
      const progressColor = isParent
        ? "color-mix(in oklab, var(--muted-foreground) 65%, black)"
        : "color-mix(in oklab, var(--primary) 65%, black)";

      const rowIndex = out.length;
      out.push({
        id: t.id,
        name: hasDates ? t.title : `⚠ ${t.title} (needs dates)`,
        start: hasDates ? parseDate(t.start_date!) : fbStart,
        end: hasDates ? parseDate(t.end_date!) : fbEnd,
        progress: hasDates ? (t.progress ?? 0) : 0,
        type: isParent ? "project" : "task",
        project: t.parent_task_id ?? undefined,
        dependencies: depsByTask.get(t.id),
        isDisabled: isParent || !hasDates,
        styles: {
          backgroundColor: barColor,
          backgroundSelectedColor: barColor,
          progressColor,
          progressSelectedColor: progressColor,
        },
      });

      if (hasDates && t.actual_end_date) {
        markers.push({
          id: t.id,
          date: parseDate(t.actual_end_date),
          rowIndex,
        });
      }
    }
    return { mapped: out, syntheticIds: synthetic, actualMarkers: markers };
  }, [ordered, deps, parentIds, themeColors]);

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

  const reorderMut = useMutation({
    mutationFn: async (updates: { id: string; sort_order: number }[]) => {
      for (const u of updates) {
        const { error } = await supabase
          .from("tasks")
          .update({ sort_order: u.sort_order } as any)
          .eq("id", u.id);
        if (error) throw error;
      }
    },
    onMutate: async (updates) => {
      await qc.cancelQueries({ queryKey: ["gantt-pro-tasks", projectId] });
      const prev = qc.getQueryData<TaskRow[]>(["gantt-pro-tasks", projectId]);
      const orderMap = new Map(updates.map((u) => [u.id, u.sort_order]));
      qc.setQueryData<TaskRow[]>(["gantt-pro-tasks", projectId], (rows) =>
        (rows ?? [])
          .map((r) => (orderMap.has(r.id) ? { ...r, sort_order: orderMap.get(r.id)! } : r))
          .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
      );
      return { prev };
    },
    onError: (e: any, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["gantt-pro-tasks", projectId], ctx.prev);
      toast.error(e.message ?? "Failed to reorder");
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["gantt-pro-tasks", projectId] });
    },
  });

  function handleDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const activeRow = ordered.find((t) => t.id === active.id);
    const overRow = ordered.find((t) => t.id === over.id);
    if (!activeRow || !overRow) return;
    if ((activeRow.parent_task_id ?? null) !== (overRow.parent_task_id ?? null)) {
      toast.info("Tasks can only be reordered within the same parent");
      return;
    }
    const siblings = ordered.filter(
      (t) => (t.parent_task_id ?? null) === (activeRow.parent_task_id ?? null),
    );
    const from = siblings.findIndex((t) => t.id === active.id);
    const to = siblings.findIndex((t) => t.id === over.id);
    if (from < 0 || to < 0) return;
    const next = arrayMove(siblings, from, to);
    const updates = next.map((t, i) => ({ id: t.id, sort_order: (i + 1) * 10 }));
    reorderMut.mutate(updates);
  }

  // Compute column width so the chart fills available pixels.
  const chartWidth = Math.max(600, containerWidth - WBS_WIDTH - 2);
  const span = mapped.reduce(
    (acc, t) => {
      if (!acc.min || t.start < acc.min) acc.min = t.start;
      if (!acc.max || t.end > acc.max) acc.max = t.end;
      return acc;
    },
    { min: null as Date | null, max: null as Date | null },
  );
  let units = 12;
  if (span.min && span.max) {
    const days = Math.max(1, (span.max.getTime() - span.min.getTime()) / 86400000);
    if (view === ViewMode.Day) units = days;
    else if (view === ViewMode.Week) units = Math.ceil(days / 7);
    else units = Math.ceil(days / 30);
  }
  const computed = Math.floor(chartWidth / Math.max(units + 2, 4));
  const columnWidth = Math.max(
    view === ViewMode.Month ? 120 : view === ViewMode.Week ? 80 : 30,
    Math.min(computed, view === ViewMode.Month ? 400 : view === ViewMode.Week ? 220 : 100),
  );

  return (
    <div
      ref={containerRef}
      className="gantt-pro-shell w-full flex flex-col min-h-[calc(100vh-220px)]"
    >
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3 px-3 py-2 border rounded-t-md bg-card">
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="text-sm font-semibold truncate">Timeline</h2>
          {onAddTask && (
            <Button size="sm" variant="outline" onClick={onAddTask}>
              <Plus className="size-3.5 mr-1" /> Add Task
            </Button>
          )}
          {syntheticIds.size > 0 && (
            <span className="text-xs text-muted-foreground hidden md:inline">
              ⚠ {syntheticIds.size} task{syntheticIds.size === 1 ? "" : "s"} need dates
            </span>
          )}
        </div>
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

      {/* Chart shell */}
      {tasksQ.isLoading ? (
        <div className="flex-1 border border-t-0 rounded-b-md bg-card p-6 text-sm text-muted-foreground">
          Loading timeline…
        </div>
      ) : ordered.length === 0 ? (
        <div className="flex-1 border border-t-0 rounded-b-md bg-card p-6 text-sm text-muted-foreground">
          No tasks yet. Add a task to populate the timeline.
        </div>
      ) : (
        mounted && (
          <div className="flex-1 min-h-0 flex border border-t-0 rounded-b-md bg-card overflow-hidden">
            <WbsPane
              rows={ordered}
              parentIds={parentIds}
              onDragEnd={handleDragEnd}
              onClick={(id) => onTaskClick?.(id)}
            />
            <div className="flex-1 min-w-0 overflow-auto">
              {mapped.length === 0 ? (
                <div className="p-6 text-sm text-muted-foreground">
                  No bars to display — add start and end dates to your tasks.
                </div>
              ) : (
                (() => {
                  // Mirror gantt-task-react seedDates to compute chart geometry.
                  const minDate = span.min ?? new Date();
                  let chartStart: Date;
                  let pxPerDay: number;
                  let datesCount: number;
                  if (view === ViewMode.Day) {
                    chartStart = addDays(minDate, -1);
                    pxPerDay = columnWidth;
                    datesCount = units + 2;
                  } else if (view === ViewMode.Week) {
                    chartStart = addDays(startOfWeekMon(minDate), -7);
                    pxPerDay = columnWidth / 7;
                    datesCount = units + 2;
                  } else {
                    const som = startOfMonth(minDate);
                    chartStart = new Date(som.getFullYear(), som.getMonth() - 1, 1);
                    pxPerDay = columnWidth / 30;
                    datesCount = units + 2;
                  }
                  const chartWidthPx = datesCount * columnWidth;
                  const chartHeightPx = HEADER_HEIGHT + mapped.length * ROW_HEIGHT;
                  const today = new Date();
                  today.setHours(0, 0, 0, 0);
                  const xFor = (d: Date) =>
                    ((d.getTime() - chartStart.getTime()) / 86400000) * pxPerDay;
                  const todayX = xFor(today);

                  return (
                    <div className="relative" style={{ width: chartWidthPx }}>
                      <Gantt
                        tasks={mapped}
                        viewMode={view}
                        listCellWidth=""
                        columnWidth={columnWidth}
                        rowHeight={ROW_HEIGHT}
                        headerHeight={HEADER_HEIGHT}
                        barBackgroundColor={themeColors.primary}
                        barBackgroundSelectedColor={themeColors.primary}
                        barProgressColor={themeColors.primaryFg}
                        barProgressSelectedColor={themeColors.primaryFg}
                        projectBackgroundColor={themeColors.muted}
                        projectBackgroundSelectedColor={themeColors.muted}
                        projectProgressColor={themeColors.mutedFg}
                        projectProgressSelectedColor={themeColors.mutedFg}
                        arrowColor={themeColors.primary}
                        todayColor="color-mix(in oklab, var(--primary) 10%, transparent)"
                        onDateChange={(t) => {
                          if (syntheticIds.has(t.id)) {
                            toast.info("Set start and end dates first");
                            return false;
                          }
                          if (parentIds.has(t.id)) {
                            toast.info("Parent dates roll up from sub-tasks");
                            return false;
                          }
                          dateMut.mutate(t);
                        }}
                        onProgressChange={(t) => {
                          if (syntheticIds.has(t.id)) {
                            toast.info("Set start and end dates first");
                            return false;
                          }
                          progressMut.mutate(t);
                        }}
                        onDelete={(t) => {
                          if (!confirm(`Delete "${t.name}"?`)) return false;
                          deleteMut.mutate(t.id);
                        }}
                        onClick={(t) => onTaskClick?.(t.id)}
                        onDoubleClick={(t) => onTaskClick?.(t.id)}
                      />
                      {/* Overlay layer — inside the same scroll container, so it
                          scrolls in lock-step with the Gantt bars. */}
                      <svg
                        className="absolute left-0 top-0 pointer-events-none"
                        width={chartWidthPx}
                        height={chartHeightPx}
                        style={{ overflow: "visible" }}
                      >
                        {actualMarkers.map((m) => {
                          const x = xFor(m.date);
                          const y =
                            HEADER_HEIGHT + m.rowIndex * ROW_HEIGHT + ROW_HEIGHT / 2;
                          const s = 6;
                          return (
                            <polygon
                              key={`mk-${m.id}`}
                              points={`${x},${y - s} ${x + s},${y} ${x},${y + s} ${x - s},${y}`}
                              fill="#16a34a"
                              stroke="#ffffff"
                              strokeWidth={1.5}
                            >
                              <title>
                                Actual finish: {m.date.toLocaleDateString()}
                              </title>
                            </polygon>
                          );
                        })}
                        {/* Today line — drawn last so it sits on top of bars. */}
                        <line
                          x1={todayX}
                          x2={todayX}
                          y1={0}
                          y2={chartHeightPx}
                          stroke="#dc2626"
                          strokeWidth={2}
                        />
                      </svg>
                    </div>
                  );
                })()
              )}
            </div>
          </div>
        )
      )}
    </div>
  );
}

function WbsPane({
  rows,
  parentIds,
  onDragEnd,
  onClick,
}: {
  rows: TaskRow[];
  parentIds: Set<string>;
  onDragEnd: (e: DragEndEvent) => void;
  onClick: (id: string) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );

  return (
    <div
      className="shrink-0 border-r-2 border-border bg-muted/30 flex flex-col"
      style={{ width: WBS_WIDTH }}
    >
      {/* Header */}
      <div
        className={`grid ${ROW_GRID} items-center px-2 gap-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground border-b bg-muted/40`}
        style={{ height: HEADER_HEIGHT }}
      >
        <span />
        <span>Task</span>
        <span className="text-right">Start</span>
        <span className="text-right">End</span>
      </div>
      {/* Rows */}
      <div className="flex-1 overflow-auto">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={rows.map((r) => r.id)} strategy={verticalListSortingStrategy}>
            {rows.map((r) => (
              <WbsRow
                key={r.id}
                row={r}
                isParent={parentIds.has(r.id)}
                onClick={() => onClick(r.id)}
              />
            ))}
          </SortableContext>
        </DndContext>
      </div>
    </div>
  );
}

function WbsRow({
  row,
  isParent,
  onClick,
}: {
  row: TaskRow;
  isParent: boolean;
  onClick: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: row.id });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    height: ROW_HEIGHT,
    opacity: isDragging ? 0.5 : 1,
  };
  const isChild = !!row.parent_task_id;
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`grid ${ROW_GRID} items-center px-2 gap-2 border-b text-sm hover:bg-accent/40 cursor-pointer`}
      onClick={onClick}
    >
      <button
        type="button"
        className="p-1 text-muted-foreground hover:text-foreground cursor-grab touch-none justify-self-center"
        {...attributes}
        {...listeners}
        onClick={(e) => e.stopPropagation()}
        aria-label="Drag to reorder"
      >
        <GripVertical className="size-3.5" />
      </button>
      <span
        className={
          "truncate " +
          (isParent
            ? "font-semibold text-foreground"
            : isChild
              ? "pl-6 text-muted-foreground"
              : "text-foreground")
        }
      >
        {row.title}
      </span>
      <span className="text-right text-xs tabular-nums text-muted-foreground">
        {fmtDate(row.start_date)}
      </span>
      <span className="text-right text-xs tabular-nums text-muted-foreground">
        {fmtDate(row.end_date)}
      </span>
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
