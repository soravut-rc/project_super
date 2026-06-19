import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTheme } from "@/hooks/use-theme";
import { Gantt, ViewMode, type Task as GTask } from "gantt-task-react";
import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import * as htmlToImage from "html-to-image";
import { jsPDF } from "jspdf";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Slider } from "@/components/ui/slider";
import { GripVertical, Link2, Plus, Trash2, Download } from "lucide-react";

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

const DEFAULT_ROW_HEIGHT = 44;
const HEADER_HEIGHT = 50;
const WBS_WIDTH = 420;
const ROW_GRID = "grid-cols-[28px_minmax(0,1fr)_84px_84px]";

type Palette = { rowBg: string; taskBg: string; taskProgress: string };
type ThemePalette = { name: string; light: Palette[]; dark: Palette[] };

const COLOR_THEMES: Record<string, ThemePalette> = {
  "1-to-all": {
    name: "1-to-All (Brand)",
    light: [
      { rowBg: "#fcf3f4", taskBg: "#f2c6ca", taskProgress: "#ad4a55" }, // Level 1: Pink (Rose)
      { rowBg: "#f2f6fa", taskBg: "#cce0f5", taskProgress: "#4a7bb0" }, // Level 2: Blue (Steel)
      { rowBg: "#fdf8f3", taskBg: "#f5dfc6", taskProgress: "#b57b3c" }, // Level 3: Orange (Sand)
      { rowBg: "#f2f7f4", taskBg: "#b5dec4", taskProgress: "#4b8761" }, // Level 4: Green (Sage)
      { rowBg: "#f7f3fa", taskBg: "#e0d4f5", taskProgress: "#7755b0" }, // Level 5: Purple (Lavender)
    ],
    dark: [
      { rowBg: "rgba(190, 18, 60, 0.1)", taskBg: "#be123c", taskProgress: "#fb7185" },
      { rowBg: "rgba(3, 105, 161, 0.1)", taskBg: "#0369a1", taskProgress: "#38bdf8" },
      { rowBg: "rgba(15, 118, 110, 0.1)", taskBg: "#0f766e", taskProgress: "#2dd4bf" },
      { rowBg: "rgba(21, 128, 61, 0.1)", taskBg: "#15803d", taskProgress: "#4ade80" },
      { rowBg: "rgba(51, 65, 85, 0.1)", taskBg: "#334155", taskProgress: "#94a3b8" },
    ]
  },
  "ocean": {
    name: "Ocean Breeze",
    light: [
      { rowBg: "#f0f9ff", taskBg: "#bae6fd", taskProgress: "#0284c7" }, // Sky
      { rowBg: "#f0fdfa", taskBg: "#99f6e4", taskProgress: "#0d9488" }, // Teal
      { rowBg: "#eff6ff", taskBg: "#bfdbfe", taskProgress: "#2563eb" }, // Blue
      { rowBg: "#f5f3ff", taskBg: "#ddd6fe", taskProgress: "#7c3aed" }, // Violet
      { rowBg: "#f8fafc", taskBg: "#cbd5e1", taskProgress: "#475569" }, // Slate
    ],
    dark: [
      { rowBg: "rgba(2, 132, 199, 0.1)", taskBg: "#0284c7", taskProgress: "#7dd3fc" },
      { rowBg: "rgba(13, 148, 136, 0.1)", taskBg: "#0d9488", taskProgress: "#5eead4" },
      { rowBg: "rgba(37, 99, 235, 0.1)", taskBg: "#2563eb", taskProgress: "#93c5fd" },
      { rowBg: "rgba(124, 58, 237, 0.1)", taskBg: "#7c3aed", taskProgress: "#c4b5fd" },
      { rowBg: "rgba(71, 85, 105, 0.1)", taskBg: "#475569", taskProgress: "#cbd5e1" },
    ]
  },
  "sunset": {
    name: "Sunset Glow",
    light: [
      { rowBg: "#fff7ed", taskBg: "#fed7aa", taskProgress: "#ea580c" }, // Orange
      { rowBg: "#fef2f2", taskBg: "#fecaca", taskProgress: "#dc2626" }, // Red
      { rowBg: "#fdf4ff", taskBg: "#f5d0fe", taskProgress: "#c026d3" }, // Fuchsia
      { rowBg: "#fffbeb", taskBg: "#fde68a", taskProgress: "#d97706" }, // Amber
      { rowBg: "#faf5ff", taskBg: "#e9d5ff", taskProgress: "#9333ea" }, // Purple
    ],
    dark: [
      { rowBg: "rgba(234, 88, 12, 0.1)", taskBg: "#ea580c", taskProgress: "#fdba74" },
      { rowBg: "rgba(220, 38, 38, 0.1)", taskBg: "#dc2626", taskProgress: "#fca5a5" },
      { rowBg: "rgba(192, 38, 211, 0.1)", taskBg: "#c026d3", taskProgress: "#f0abfc" },
      { rowBg: "rgba(217, 119, 6, 0.1)", taskBg: "#d97706", taskProgress: "#fcd34d" },
      { rowBg: "rgba(147, 51, 234, 0.1)", taskBg: "#9333ea", taskProgress: "#d8b4fe" },
    ]
  },
  "forest": {
    name: "Lush Forest",
    light: [
      { rowBg: "#f0fdf4", taskBg: "#bbf7d0", taskProgress: "#16a34a" }, // Green
      { rowBg: "#f7fee7", taskBg: "#d9f99d", taskProgress: "#65a30d" }, // Lime
      { rowBg: "#ecfdf5", taskBg: "#a7f3d0", taskProgress: "#059669" }, // Emerald
      { rowBg: "#f0fdfa", taskBg: "#99f6e4", taskProgress: "#0d9488" }, // Teal
      { rowBg: "#f8fafc", taskBg: "#cbd5e1", taskProgress: "#475569" }, // Slate
    ],
    dark: [
      { rowBg: "rgba(22, 163, 74, 0.1)", taskBg: "#16a34a", taskProgress: "#86efac" },
      { rowBg: "rgba(101, 163, 13, 0.1)", taskBg: "#65a30d", taskProgress: "#bef264" },
      { rowBg: "rgba(5, 150, 105, 0.1)", taskBg: "#059669", taskProgress: "#6ee7b7" },
      { rowBg: "rgba(13, 148, 136, 0.1)", taskBg: "#0d9488", taskProgress: "#5eead4" },
      { rowBg: "rgba(71, 85, 105, 0.1)", taskBg: "#475569", taskProgress: "#cbd5e1" },
    ]
  }
};

type OrderedTask = TaskRow & { depth: number; rootIndex: number; rowBg: string; taskBg: string; taskProgress: string };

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
  const [colorTheme, setColorTheme] = useState<string>("1-to-all");
  const [wbsWidth, setWbsWidth] = useState(420);
  const [zoomLevel, setZoomLevel] = useState(100);
  const [rowHeight, setRowHeight] = useState(DEFAULT_ROW_HEIGHT);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const wbsScrollRef = useRef<HTMLDivElement>(null);
  const ganttScrollRef = useRef<HTMLDivElement>(null);
  const isSyncingLeft = useRef(false);
  const isSyncingRight = useRef(false);

  const handleGanttScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (isSyncingRight.current) {
      isSyncingRight.current = false;
      return;
    }
    if (wbsScrollRef.current) {
      isSyncingLeft.current = true;
      wbsScrollRef.current.scrollTop = e.currentTarget.scrollTop;
    }
  };

  const handleWbsScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (isSyncingLeft.current) {
      isSyncingLeft.current = false;
      return;
    }
    if (ganttScrollRef.current) {
      isSyncingRight.current = true;
      ganttScrollRef.current.scrollTop = e.currentTarget.scrollTop;
    }
  };

  const containerRef = useRef<HTMLDivElement>(null);
  const chartContainerRef = useRef<HTMLDivElement>(null);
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

  const { theme } = useTheme();
  const arrowColor = theme === "dark" ? "#94a3b8" : "#64748b";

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
    const currentPaletteGroup = COLOR_THEMES[colorTheme] || COLOR_THEMES["1-to-all"];
    const palettes = theme === "dark" ? currentPaletteGroup.dark : currentPaletteGroup.light;
    const out: OrderedTask[] = [];
    let rootCounter = 0;
    function addChildren(parentId: string | null, depth: number, currentRoot: number) {
      const children = byParent.get(parentId) ?? [];
      for (const child of children) {
        const rootIndex = depth === 0 ? rootCounter++ : currentRoot;
        // Color by depth (level) instead of root task group
        const palette = palettes[depth % palettes.length];
        out.push({ 
          ...child, 
          depth, 
          rootIndex, 
          rowBg: palette.rowBg, 
          taskBg: palette.taskBg, 
          taskProgress: palette.taskProgress 
        });
        addChildren(child.id, depth + 1, rootIndex);
      }
    }
    addChildren(null, 0, 0);
    return out;
  }, [tasks, theme, colorTheme]);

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

      const isRoot = !t.parent_task_id;
      const barColor = hasDates
        ? t.taskBg
        : "rgba(150, 150, 150, 0.25)";
      const progressColor = t.taskProgress;

      // Revert colors: no swapping!
      const finalBgColor = barColor;
      const finalProgressColor = progressColor;

      const rowIndex = out.length;
      out.push({
        id: t.id,
        name: hasDates ? t.title : `⚠ ${t.title} (needs dates)`,
        start: hasDates ? parseDate(t.start_date!) : fbStart,
        end: hasDates ? parseDate(t.end_date!) : fbEnd,
        progress: hasDates ? (t.progress ?? 0) : 0,
        type: "task", // Force all to be 'task' to allow resizing and consistent rect shapes
        project: t.parent_task_id ?? undefined,
        dependencies: depsByTask.get(t.id),
        isDisabled: isParent || !hasDates,
        styles: {
          backgroundColor: finalBgColor,
          backgroundSelectedColor: finalBgColor,
          progressColor: finalProgressColor,
          progressSelectedColor: finalProgressColor,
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
  }, [ordered, deps, parentIds]);

  const dateMut = useMutation({
    mutationFn: async (t: GTask) => {
      const updates = [{ id: t.id, start_date: toISO(t.start), end_date: toISO(t.end) }];
      
      // Auto-rollup parents
      let currentTask = ordered.find((x) => x.id === t.id);
      let currentStart = t.start;
      let currentEnd = t.end;
      
      while (currentTask && currentTask.parent_task_id) {
         const parent = ordered.find((x) => x.id === currentTask!.parent_task_id);
         if (!parent) break;
         
         let pStart = parent.start_date ? parseDate(parent.start_date) : currentStart;
         let pEnd = parent.end_date ? parseDate(parent.end_date) : currentEnd;
         let changed = false;
         
         if (currentStart < pStart) { pStart = currentStart; changed = true; }
         if (currentEnd > pEnd) { pEnd = currentEnd; changed = true; }
         
         if (changed) {
            updates.push({ id: parent.id, start_date: toISO(pStart), end_date: toISO(pEnd) });
            currentStart = pStart;
            currentEnd = pEnd;
            currentTask = parent;
         } else {
            break;
         }
      }
      
      for (const u of updates) {
         const { error } = await supabase.from("tasks").update({ start_date: u.start_date, end_date: u.end_date } as any).eq("id", u.id);
         if (error) throw error;
      }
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

  const exportToExcel = async () => {
    try {
      if (ordered.length === 0) {
        toast.info("No tasks to export");
        return;
      }

      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet("Project Timeline", {
        views: [{ state: 'frozen', xSplit: 7, ySplit: 1 }]
      });

      // 1. Calculate project span
      let minDate: Date | null = null;
      let maxDate: Date | null = null;

      ordered.forEach(t => {
        if (t.start_date) {
          const d = new Date(t.start_date);
          d.setHours(0,0,0,0);
          if (!minDate || d < minDate) minDate = new Date(d);
        }
        if (t.end_date) {
          const d = new Date(t.end_date);
          d.setHours(0,0,0,0);
          if (!maxDate || d > maxDate) maxDate = new Date(d);
        }
      });

      if (!minDate || !maxDate) {
        minDate = new Date();
        maxDate = new Date();
      }
      
      // Add a bit of padding (start 2 days before, end 2 days after)
      minDate.setDate(minDate.getDate() - 2);
      maxDate.setDate(maxDate.getDate() + 2);

      // Create array of dates
      const dateColumns: Date[] = [];
      let curDate = new Date(minDate);
      while (curDate <= maxDate) {
        dateColumns.push(new Date(curDate));
        curDate.setDate(curDate.getDate() + 1);
      }

      // 2. Define Columns
      const columns: Partial<ExcelJS.Column>[] = [
        { header: 'Task Name', key: 'name', width: 30 },
        { header: 'Start Date', key: 'start', width: 15 },
        { header: 'End Date', key: 'end', width: 15 },
        { header: 'Duration (Days)', key: 'duration', width: 15 },
        { header: 'Progress (%)', key: 'progress', width: 15 },
        { header: 'Dependencies', key: 'dependencies', width: 20 },
        { header: 'Actual End Date', key: 'actual_end', width: 15 }
      ];

      dateColumns.forEach((d, idx) => {
        columns.push({
          header: d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
          key: `date_${idx}`,
          width: 4 // narrow columns for Gantt look
        });
      });

      sheet.columns = columns;

      // Style the header row
      sheet.getRow(1).font = { bold: true };
      sheet.getRow(1).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE2E8F0' } // Slate 200
      };
      sheet.getRow(1).alignment = { horizontal: 'center' };

      // Set weekend column backgrounds
      dateColumns.forEach((d, idx) => {
        const col = sheet.getColumn(8 + idx);
        if (d.getDay() === 0 || d.getDay() === 6) {
          col.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFFFFBEB' } // Amber 50 (Very light yellow for weekends)
          };
        }
      });

      // Helper to calculate task depth for indentation
      const getDepth = (taskId: string): number => {
        let depth = 0;
        let current = ordered.find(t => t.id === taskId);
        while (current && current.parent_task_id) {
          depth++;
          current = ordered.find(t => t.id === current!.parent_task_id);
        }
        return depth;
      };

      // Helper to convert #RRGGBB to FF RRGGBB
      const hexToArgb = (hex: string) => "FF" + hex.replace("#", "").toUpperCase();

      // 3. Add Rows and Fill Gantt
      ordered.forEach(t => {
        const start = t.start_date ? new Date(t.start_date) : null;
        if (start) start.setHours(0,0,0,0);
        const end = t.end_date ? new Date(t.end_date) : null;
        if (end) end.setHours(0,0,0,0);
        const actualEnd = t.actual_end_date ? new Date(t.actual_end_date) : null;
        
        let duration = "";
        if (start && end) {
          duration = String(Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86400000)));
        }

        const rowData: Record<string, any> = {
          name: t.title,
          start: start ? start.toLocaleDateString() : "",
          end: end ? end.toLocaleDateString() : "",
          duration: duration,
          progress: t.progress ?? 0,
          dependencies: deps.filter(d => d.task_id === t.id).map(d => ordered.find(o => o.id === d.depends_on_task_id)?.title || "").join(", "),
          actual_end: actualEnd ? actualEnd.toLocaleDateString() : ""
        };

        const row = sheet.addRow(rowData);
        const rowBgArgb = hexToArgb(t.rowBg);
        const taskBgArgb = hexToArgb(t.taskBg);
        const taskProgArgb = hexToArgb(t.taskProgress);
        
        // Color the data columns with rowBg
        for(let i=1; i<=7; i++) {
          row.getCell(i).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBgArgb } };
        }

        // Color the Gantt chart cells
        dateColumns.forEach((d, idx) => {
          const cell = row.getCell(8 + idx);
          const isWeekend = d.getDay() === 0 || d.getDay() === 6;
          
          if (start && end && d >= start && d <= end) {
            // Task Bar
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: taskBgArgb } };
            cell.border = {
              top: {style:'thin', color: {argb: taskProgArgb}},
              bottom: {style:'thin', color: {argb: taskProgArgb}},
              left: {style:'thin', color: {argb: taskProgArgb}},
              right: {style:'thin', color: {argb: taskProgArgb}}
            };
          } else {
            // Empty track
            // Use faint yellow for weekends, otherwise the phase row background
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: isWeekend ? 'FFFFE4B5' : rowBgArgb } }; // Moccasin/Faint Yellow
          }
        });
        
        // Center align data columns, left align name with indentation
        row.getCell(1).alignment = { horizontal: 'left', indent: getDepth(t.id) };
        for (let i = 2; i <= 7; i++) {
          row.getCell(i).alignment = { horizontal: 'center' };
        }
      });

      // Add border to data columns
      sheet.eachRow((row, rowNumber) => {
        for(let i=1; i<=7; i++) {
          row.getCell(i).border = {
            top: {style:'thin', color: {argb:'FFCBD5E1'}},
            bottom: {style:'thin', color: {argb:'FFCBD5E1'}},
            left: {style:'thin', color: {argb:'FFCBD5E1'}},
            right: {style:'thin', color: {argb:'FFCBD5E1'}}
          };
        }
      });

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      saveAs(blob, "Project_Timeline.xlsx");
      toast.success("Exported Gantt to Excel!");
    } catch (err) {
      console.error("Excel export error:", err);
      toast.error(`Failed to generate Excel file: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const exportToPDF = async () => {
    try {
      const el = containerRef.current;
      if (!el) return;
      
      // Capture the specific wrapper that contains WBS + Chart (ignoring the toolbar)
      const captureTarget = el.querySelector(".flex-1.min-h-0.flex") as HTMLElement;
      const scrollContainer = el.querySelector(".flex-1.min-w-0.overflow-auto") as HTMLElement;
      
      if (!captureTarget || !scrollContainer) {
        toast.error("Could not find chart element to capture.");
        return;
      }

      toast.info("Preparing PDF... screen may flicker");

      // Save original styles
      const origTargetWidth = captureTarget.style.width;
      const origTargetHeight = captureTarget.style.height;
      const origTargetOverflow = captureTarget.style.overflow;
      
      const origScrollWidth = scrollContainer.style.width;
      const origScrollOverflow = scrollContainer.style.overflow;

      // Expand DOM temporarily to full width so html2canvas sees everything
      const totalWidth = wbsWidth + scrollContainer.scrollWidth;
      captureTarget.style.width = `${totalWidth}px`;
      captureTarget.style.height = 'max-content';
      captureTarget.style.overflow = 'visible';
      
      scrollContainer.style.width = `${scrollContainer.scrollWidth}px`;
      scrollContainer.style.overflow = 'visible';

      // Wait a tick for DOM layout to update
      await new Promise(r => setTimeout(r, 150));

      // --- FIX FOR FIREFOX SVG FILTER & TRANSPARENCY BUGS ---
      // 1. Manually remove 'filter' attributes from SVG elements to prevent black drop-shadow boxes
      const elementsWithFilter = captureTarget.querySelectorAll('[filter]');
      const originalFilters = new Map();
      elementsWithFilter.forEach((el, i) => {
        originalFilters.set(i, el.getAttribute('filter'));
        el.removeAttribute('filter');
      });

      // 2. Generate the raw canvas
      const rawCanvas = await htmlToImage.toCanvas(captureTarget, { 
        pixelRatio: 2,
        backgroundColor: "#ffffff",
        style: { backgroundColor: "#ffffff" }
      });
      
      // Restore the filters to the DOM
      elementsWithFilter.forEach((el, i) => {
        el.setAttribute('filter', originalFilters.get(i));
      });

      // 3. Draw onto a guaranteed white canvas (Firefox sometimes ignores html-to-image backgroundColor,
      // resulting in a transparent canvas that turns black when saved as JPEG).
      const finalCanvas = document.createElement("canvas");
      finalCanvas.width = rawCanvas.width;
      finalCanvas.height = rawCanvas.height;
      const ctx = finalCanvas.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, finalCanvas.width, finalCanvas.height);
      ctx.drawImage(rawCanvas, 0, 0);
      
      const imgData = finalCanvas.toDataURL("image/jpeg", 0.95);
      
      // Prevent crash if canvas is empty
      if (finalCanvas.width === 0 || finalCanvas.height === 0) {
        toast.error("Generated canvas is empty.");
        return;
      }

      const pdf = new jsPDF({
        orientation: finalCanvas.width > finalCanvas.height ? "landscape" : "portrait",
        unit: "mm",
        format: [finalCanvas.width * 0.264583, finalCanvas.height * 0.264583]
      });
      
      pdf.addImage(imgData, "JPEG", 0, 0, finalCanvas.width * 0.264583, finalCanvas.height * 0.264583);
      pdf.save("Project_Timeline.pdf");
      toast.success("Exported to PDF");

      // Restore DOM immediately after capture
      captureTarget.style.width = origTargetWidth;
      captureTarget.style.height = origTargetHeight;
      captureTarget.style.overflow = origTargetOverflow;
      
      scrollContainer.style.width = origScrollWidth;
      scrollContainer.style.overflow = origScrollOverflow;

    } catch (err) {
      console.error("PDF export error:", err);
      toast.error(`Failed to generate PDF: ${err instanceof Error ? err.message : String(err)}`);
      
      // Ensure DOM is restored even on error
      const el = containerRef.current;
      if (el) {
        const captureTarget = el.querySelector(".flex-1.min-h-0.flex") as HTMLElement;
        const scrollContainer = el.querySelector(".flex-1.min-w-0.overflow-auto") as HTMLElement;
        if (captureTarget) {
          captureTarget.style.width = '';
          captureTarget.style.height = '';
          captureTarget.style.overflow = '';
        }
        if (scrollContainer) {
          scrollContainer.style.width = '';
          scrollContainer.style.overflow = '';
        }
      }
    }
  };

  // Compute column width so the chart fills available pixels.
  const chartWidth = Math.max(600, containerWidth - wbsWidth - 2);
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
  let columnWidth = Math.max(
    view === ViewMode.Month ? 120 : view === ViewMode.Week ? 80 : 30,
    Math.min(computed, view === ViewMode.Month ? 400 : view === ViewMode.Week ? 220 : 100),
  ) * (zoomLevel / 100);

  // Prevent text overlap on extreme zoom out (but allow user to squeeze if they want)
  columnWidth = Math.max(
    view === ViewMode.Month ? 30 : view === ViewMode.Week ? 20 : 10,
    columnWidth
  );

  // --- START COMPUTATIONS ---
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
  const chartHeightPx = HEADER_HEIGHT + mapped.length * rowHeight;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const xFor = (d: Date) => ((d.getTime() - chartStart.getTime()) / 86400000) * pxPerDay;
  const todayX = xFor(today);

  // Pre-compute month and weekend blocks
  const monthBlocks: { id: number; x: number; width: number }[] = [];
  const weekendBlocks: { id: number; x: number; width: number }[] = [];
  if (span.min && span.max) {
    let curMonth = new Date(span.min.getFullYear(), span.min.getMonth(), 1);
    let isEven = false;
    while (curMonth <= span.max) {
      const nextMonth = new Date(curMonth.getFullYear(), curMonth.getMonth() + 1, 1);
      const startX = Math.max(0, xFor(curMonth));
      const endX = xFor(nextMonth);
      if (isEven) {
        monthBlocks.push({ id: curMonth.getTime(), x: startX, width: endX - startX });
      }
      isEven = !isEven;
      curMonth = nextMonth;
    }

    if (view === ViewMode.Day || view === ViewMode.Week) {
      let curWknd = new Date(chartStart);
      curWknd.setHours(0, 0, 0, 0);
      while (curWknd.getDay() !== 6) {
        curWknd.setDate(curWknd.getDate() + 1);
      }
      while (curWknd <= span.max) {
        const saturdayX = xFor(curWknd);
        const monday = new Date(curWknd);
        monday.setDate(monday.getDate() + 2);
        const mondayX = xFor(monday);
        weekendBlocks.push({ id: curWknd.getTime(), x: saturdayX, width: mondayX - saturdayX });
        curWknd.setDate(curWknd.getDate() + 7);
      }
    }
  }
  // --- END COMPUTATIONS ---

  // DOM Hack: Inject background highlights and fix text into the Gantt SVG natively
  // so they scroll and scale perfectly with the chart's internal mechanics.
  useEffect(() => {
    const c = chartContainerRef.current;
    if (!c) return;

    const applyHacks = () => {
      // Find the main chart SVG (not the Header or TaskList SVGs).
      // The chart SVG will contain the .grid or .content groups.
      const svgs = Array.from(c.querySelectorAll("svg"));
      if (svgs.length === 0) return;
      const svg = svgs.find(s => s.querySelector('.grid') || s.querySelector('g.content') || s.querySelector('g.gantt-grid')) || svgs[svgs.length - 1];
      if (!svg) return;

      // 0. Clean up native backgrounds so our custom themes show through!
      // Apply to ALL SVGs since gantt-task-react may render the header in a separate SVG
      svgs.forEach(s => {
         // Force the wrapper divs to be transparent
         let parent = s.parentElement;
         while (parent && parent.className !== "relative") {
            parent.style.setProperty("background-color", "transparent", "important");
            parent.style.setProperty("background", "transparent", "important");
            parent = parent.parentElement;
         }

         Array.from(s.querySelectorAll("rect")).forEach(r => {
            const yVal = parseFloat(r.getAttribute("y") || "0");
            const hVal = parseFloat(r.getAttribute("height") || "0");
            if (Math.abs(yVal) < 1 && Math.abs(hVal - HEADER_HEIGHT) < 1) {
               r.style.setProperty("fill", "transparent", "important");
            }

            if (theme === "dark") {
               try {
                  const compFill = window.getComputedStyle(r).fill.replace(/\s+/g, '');
                  if (compFill === "rgb(255,255,255)" || compFill === "#ffffff" || compFill === "#fff" ||
                      compFill === "rgb(245,245,245)" || compFill === "#f5f5f5" ||
                      compFill === "rgb(244,244,244)" || compFill === "#f4f4f4") {
                     r.style.setProperty("fill", "transparent", "important");
                  }
               } catch (e) {}
            }
         });
         
         Array.from(s.querySelectorAll("text")).forEach(t => {
            const yStr = t.getAttribute("y") || "0";
            if (parseFloat(yStr) <= HEADER_HEIGHT) {
               t.style.setProperty("fill", theme === "dark" ? "#cbd5e1" : "#475569", "important");
            }
         });

         Array.from(s.querySelectorAll("line")).forEach(l => {
            const y1Str = l.getAttribute("y1") || "0";
            const y2Str = l.getAttribute("y2") || "0";
            if (parseFloat(y1Str) <= HEADER_HEIGHT && parseFloat(y2Str) <= HEADER_HEIGHT) {
               l.style.setProperty("stroke", theme === "dark" ? "#334155" : "#e2e8f0", "important");
            }
         });
      });

      let gridGroup = svg.querySelector('g.grid') || svg.querySelector('g.gantt-grid');
      if (gridGroup) {
         Array.from(gridGroup.querySelectorAll("rect")).forEach(r => {
            if (!r.closest(".gantt-custom-bg")) {
               r.style.setProperty("display", "none", "important");
            }
         });
      }

      // 1. Process standard rects and labels
      // Remove native arrows because we draw our own if needed, or hide them
      const currentHash = `${view}-${columnWidth}-${chartWidthPx}-${chartHeightPx}`;

      // 1. Fix Day Header Texts (remove "Mon, ")
      if (view === ViewMode.Day) {
        // Apply text fix to ALL svgs (Header SVG needs it!)
        svgs.forEach(s => {
          const texts = s.querySelectorAll("text");
          texts.forEach((t) => {
            if (t.textContent && t.textContent.includes(",")) {
              t.textContent = t.textContent.split(",")[1].trim();
            }
          });
        });
      }

      // 1.5 Inject Perfect Vertical Grid Lines 
      // (Because native gantt-task-react skips lines when columnWidth < 60)
      const existingTicks = svg.querySelector(".gantt-custom-ticks");
      if (existingTicks) {
        if (existingTicks.getAttribute("data-hash") === currentHash) {
           // Ticks are up to date
        } else {
           existingTicks.remove();
        }
      }

      if (!svg.querySelector(".gantt-custom-ticks")) {
        const ticksGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
        ticksGroup.setAttribute("class", "gantt-custom-ticks");
        ticksGroup.setAttribute("data-hash", currentHash);

        for (let i = 0; i <= datesCount; i++) {
          const x = i * columnWidth;
          const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
          line.setAttribute("x1", x.toString());
          line.setAttribute("x2", x.toString());
          line.setAttribute("y1", "0");
          line.setAttribute("y2", chartHeightPx.toString());
          line.setAttribute("stroke", "#e2e8f0"); // Tailwind slate-200
          line.setAttribute("stroke-width", "1");
          ticksGroup.appendChild(line);
        }

        let gridGroup = svg.querySelector('g.grid') || svg.querySelector('g.gantt-grid');
        if (gridGroup) {
          gridGroup.insertBefore(ticksGroup, gridGroup.firstChild?.nextSibling || gridGroup.firstChild);
        }
      }

      const existingBg = svg.querySelector(".gantt-custom-bg");
      if (existingBg) {
        if (existingBg.getAttribute("data-hash") === currentHash) {
           // Backgrounds are up to date
        } else {
           existingBg.remove();
        }
      }

      // Ensure <defs> exists for our clip paths
      let defs = svg.querySelector("defs.gantt-pro-defs");
      if (!defs) {
        defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
        defs.setAttribute("class", "gantt-pro-defs");
        svg.insertBefore(defs, svg.firstChild);
      }

      // 3. Inject CSS overrides for Subtask and Maintask heights
      const barWrappers = Array.from(svg.querySelectorAll('g[tabindex="0"]'));
      barWrappers.forEach((wrapper, index) => {
        const task = mapped[index];
        if (!task || task.id === "phantom-padding-task") return;
        
        const isSubtask = !!task.project;
        const rects = wrapper.querySelectorAll("rect");
        if (rects.length < 2) return;
        
        const bgRect = rects[0];
        const progressRect = rects[1];
        
        const originalHeight = rowHeight * 0.6;
        let bgHeight = originalHeight;
        let progHeight = originalHeight * 0.4; // Progress is always thin!

        if (isSubtask) {
          bgHeight = originalHeight; // Subtask background is normal
        } else {
          bgHeight = rowHeight * 0.75; // Main tasks are thick
        }

        [bgRect, progressRect].forEach((rect, i) => {
          const h = i === 0 ? bgHeight : progHeight;
          
          const savedRowHeight = rect.getAttribute("data-row-height");
          let currentY = 0;
          if (savedRowHeight !== rowHeight.toString()) {
            // Row height changed (or first time), use the new Y calculated by React
            currentY = parseFloat(rect.getAttribute("y") || "0");
            rect.setAttribute("data-orig-y", currentY.toString());
            rect.setAttribute("data-row-height", rowHeight.toString());
          } else {
            // Same row height, use the cached original Y
            currentY = parseFloat(rect.getAttribute("data-orig-y") || "0");
          }

          rect.setAttribute("y", (currentY + (originalHeight - h) / 2).toString());
          rect.setAttribute("height", h.toString());
          rect.setAttribute("rx", "4"); // rounded corners
        });

        // 4. Smart text color clipping hack! (Pure white text)
        const parentG = wrapper.parentElement;
        if (!parentG) return;
        
        const textNode = parentG.querySelector("text:not(.barLabelLight)") as SVGTextElement | null;
        if (textNode && progressRect) {
          // Force text to ALWAYS be centered inside the background bar, 
          // preventing the library from jumping it outside when zoomed out
          const bgX = parseFloat(bgRect.getAttribute("x") || "0");
          const bgWidth = parseFloat(bgRect.getAttribute("width") || "0");
          const centerX = bgX + bgWidth / 2;
          
          // User requested ALL WHITE text for Gantt bars ONLY IN DARK MODE
          const outsideColor = theme === "dark" ? "#ffffff" : "#334155";
          const insideColor = "#ffffff";

          textNode.setAttribute("x", centerX.toString());
          textNode.style.setProperty("text-anchor", "middle", "important");
          textNode.style.setProperty("fill", outsideColor, "important"); // Base text (outside progress)
          textNode.style.mixBlendMode = ""; // Remove any previous mixBlendMode
          
          const clipId = `clip-prog-${task.id}`;
          let clipPath = defs!.querySelector(`[id="${clipId}"]`);
          if (!clipPath) {
            clipPath = document.createElementNS("http://www.w3.org/2000/svg", "clipPath");
            clipPath.setAttribute("id", clipId);
            const clipRect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
            clipPath.appendChild(clipRect);
            defs!.appendChild(clipPath);
          }
          
          const clipRect = clipPath.firstChild as Element;
          ["x", "width", "rx"].forEach(attr => {
             clipRect.setAttribute(attr, (progressRect as Element).getAttribute(attr) || "0");
          });
          // Fix: Make the clipPath height cover the full background height 
          // to prevent the text from being vertically sliced when rowHeight is small!
          clipRect.setAttribute("y", bgRect.getAttribute("y") || "0");
          clipRect.setAttribute("height", bgRect.getAttribute("height") || "0");

          let lightText = parentG.querySelector("text.barLabelLight") as SVGTextElement;
          if (!lightText) {
             lightText = textNode.cloneNode(true) as SVGTextElement;
             lightText.classList.add("barLabelLight");
             parentG.appendChild(lightText);
          } else {
             lightText.textContent = textNode.textContent;
             ["x", "y"].forEach(attr => {
               lightText.setAttribute(attr, textNode.getAttribute(attr) || "0");
             });
             lightText.style.setProperty("text-anchor", "middle", "important");
          }
          lightText.style.setProperty("fill", insideColor, "important");
          lightText.style.pointerEvents = "none";
          lightText.style.mixBlendMode = "normal";
          const absoluteUrl = window.location.href.split('#')[0];
          lightText.setAttribute("clip-path", `url("${absoluteUrl}#${clipId}")`);
        }
      });

      if (!svg.querySelector(".gantt-custom-bg")) {
        const bgGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
        bgGroup.setAttribute("class", "gantt-custom-bg");
        bgGroup.setAttribute("data-hash", currentHash);

        // Draw Row backgrounds
        for (let i = 0; i < mapped.length; i++) {
          const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
          rect.setAttribute("x", "0");
          rect.setAttribute("y", String(HEADER_HEIGHT + i * rowHeight));
          rect.setAttribute("width", "100%");
          rect.setAttribute("height", String(rowHeight));
          
          const oTask = ordered[i];
          if (oTask) {
             rect.setAttribute("fill", oTask.rowBg);
          } else {
             rect.setAttribute("fill", i % 2 === 0 ? (theme === "dark" ? "transparent" : "#ffffff") : (theme === "dark" ? "rgba(255,255,255,0.02)" : "#f8f9fa"));
          }
          bgGroup.appendChild(rect);
        }

        monthBlocks.forEach((b) => {
          const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
          rect.setAttribute("x", b.x.toString());
          rect.setAttribute("y", "0");
          rect.setAttribute("width", b.width.toString());
          rect.setAttribute("height", chartHeightPx.toString());
          rect.setAttribute("fill", theme === "dark" ? "#cbd5e1" : "#64748b");
          rect.setAttribute("opacity", theme === "dark" ? "0.03" : "0.1");
          rect.setAttribute("pointer-events", "none");
          bgGroup.appendChild(rect);
        });

        weekendBlocks.forEach((b) => {
          const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
          rect.setAttribute("x", b.x.toString());
          rect.setAttribute("y", "0");
          rect.setAttribute("width", b.width.toString());
          rect.setAttribute("height", chartHeightPx.toString());
          rect.setAttribute("fill", theme === "dark" ? "#ffffff" : "#fef08a");
          rect.setAttribute("opacity", theme === "dark" ? "0.02" : "0.4");
          rect.setAttribute("pointer-events", "none");
          bgGroup.appendChild(rect);
        });

        // Inject into the internal <g> that actually receives the transform during scroll.
        // We specifically want 'g.grid' so it sits on top of the grid background
        let gridGroup = svg.querySelector('g.grid') || svg.querySelector('g.gantt-grid');
        if (gridGroup) {
          gridGroup.appendChild(bgGroup);
        } else {
          // Fallback: append to content group but with blend-mode it will look fine
          let targetGroup = svg.querySelector('g.content');
          if (!targetGroup) {
            const gs = Array.from(svg.querySelectorAll('g'));
            targetGroup = gs.sort((a, b) => b.children.length - a.children.length)[0] || svg;
          }
          targetGroup.appendChild(bgGroup);
        }
      }

      // 3. Inject Actual Markers and Today line
      const existingFg = svg.querySelector(".gantt-custom-fg");
      if (existingFg) {
        if (existingFg.getAttribute("data-hash") === currentHash) {
           // Foreground is up to date
        } else {
           existingFg.remove();
        }
      }

      if (!svg.querySelector(".gantt-custom-fg")) {
        const fgGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
        fgGroup.setAttribute("class", "gantt-custom-fg");
        fgGroup.setAttribute("data-hash", currentHash);

        // Actual Markers
        actualMarkers.forEach((m) => {
          const x = xFor(m.date);
          const y = HEADER_HEIGHT + m.rowIndex * rowHeight + rowHeight / 2;
          const s = 6;
          const poly = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
          poly.setAttribute("points", `${x},${y - s} ${x + s},${y} ${x},${y + s} ${x - s},${y}`);
          poly.setAttribute("fill", "#16a34a");
          poly.setAttribute("stroke", "#ffffff");
          poly.setAttribute("stroke-width", "1.5");
          const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
          title.textContent = `Actual finish: ${m.date.toLocaleDateString()}`;
          poly.appendChild(title);
          fgGroup.appendChild(poly);
        });

        // Today Line
        const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
        line.setAttribute("x1", todayX.toString());
        line.setAttribute("x2", todayX.toString());
        line.setAttribute("y1", "0");
        line.setAttribute("y2", chartHeightPx.toString());
        line.setAttribute("stroke", "#dc2626");
        line.setAttribute("stroke-width", "2");
        line.setAttribute("stroke-dasharray", "4 2");
        fgGroup.appendChild(line);

        // Append the foreground group (markers/today line) to the very end of the target group
        // so it overlays the bars.
        let targetGroup = svg.querySelector('g.content') || svg.querySelector('g.grid');
        if (!targetGroup) {
          const gs = Array.from(svg.querySelectorAll('g'));
          targetGroup = gs.sort((a, b) => b.children.length - a.children.length)[0] || svg;
        }
        targetGroup.appendChild(fgGroup);
      }
    };

    const observer = new MutationObserver(() => {
      // Disconnect before applying hacks to prevent infinite mutation loops!
      observer.disconnect();
      applyHacks();
      observer.observe(c, { childList: true, subtree: true, characterData: true });
    });
    observer.observe(c, { childList: true, subtree: true, characterData: true });

    // Initial apply
    setTimeout(applyHacks, 10);

    return () => observer.disconnect();
  }, [view, mapped, columnWidth, monthBlocks, weekendBlocks, actualMarkers, chartHeightPx, todayX, rowHeight, theme, colorTheme]);

  return (
    <div
      ref={containerRef}
      className="gantt-pro-shell w-full flex flex-col min-h-[calc(100vh-220px)]"
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 border rounded-t-md bg-card">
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
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-3 hidden md:flex">
            <span className="text-xs font-medium text-muted-foreground w-10">Width</span>
            <Slider
              value={[wbsWidth]}
              onValueChange={(v) => setWbsWidth(v[0])}
              min={200}
              max={800}
              step={10}
              className="w-20"
            />
          </div>
          <div className="flex items-center gap-3 hidden xl:flex">
            <span className="text-xs font-medium text-muted-foreground w-10">Height</span>
            <Slider
              value={[rowHeight]}
              onValueChange={(v) => setRowHeight(v[0])}
              min={30}
              max={80}
              step={2}
              className="w-20"
            />
          </div>
          <div className="flex items-center gap-3 hidden md:flex">
            <span className="text-xs font-medium text-muted-foreground w-10">Zoom</span>
            <Slider
              value={[zoomLevel]}
              onValueChange={(v) => setZoomLevel(v[0])}
              min={10}
              max={200}
              step={5}
              className="w-20"
            />
          </div>
          <div className="flex gap-1">
            <select
              className="border rounded px-3 py-1.5 text-sm bg-background hover:bg-muted/50 cursor-pointer"
              value={colorTheme}
              onChange={(e) => setColorTheme(e.target.value)}
            >
              {Object.entries(COLOR_THEMES).map(([key, t]) => (
                <option key={key} value={key}>{t.name}</option>
              ))}
            </select>
            <select
              className="border rounded px-3 py-1.5 text-sm bg-background hover:bg-muted/50 cursor-pointer"
              value={view}
              onChange={(e) => setView(e.target.value as ViewMode)}
            >
              <option value={ViewMode.Day}>Day</option>
              <option value={ViewMode.Week}>Week</option>
              <option value={ViewMode.Month}>Month</option>
            </select>
          </div>
          
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline" className="gap-2">
                <Download className="size-4" />
                <span className="hidden md:inline">Export</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={exportToPDF} className="cursor-pointer">
                Export to PDF (Visual)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={exportToExcel} className="cursor-pointer">
                Export to Excel (Data)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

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
              width={wbsWidth}
              rowHeight={rowHeight}
              scrollRef={wbsScrollRef}
              onScroll={handleWbsScroll}
              onDragEnd={handleDragEnd}
              onClick={(id) => onTaskClick?.(id)}
            />
            <div 
              className="flex-1 min-w-0 overflow-auto"
              ref={ganttScrollRef}
              onScroll={handleGanttScroll}
            >
              {mapped.length === 0 ? (
                <div className="p-6 text-sm text-muted-foreground">
                  No bars to display — add start and end dates to your tasks.
                </div>
              ) : (
                (() => {
                  return (
                    <div ref={chartContainerRef} className="relative" style={{ width: chartWidthPx }}>
                      <style>{`
                        .gantt-pro-shell svg text {
                          font-size: ${Math.max(10, Math.min(14, rowHeight * 0.32))}px !important;
                          letter-spacing: -0.2px;
                        }
                        /* Dark mode text colors for the calendar header */
                        ${theme === "dark" ? `
                        .gantt-pro-shell .calendarTopTick text,
                        .gantt-pro-shell .calendarBottomTick text {
                          fill: #cbd5e1 !important;
                        }
                        .gantt-pro-shell .calendarTopTick line,
                        .gantt-pro-shell .calendarBottomTick line {
                          stroke: #334155 !important;
                        }
                        .gantt-pro-shell rect.calendarHeader,
                        .gantt-pro-shell rect.calendarBottomLine,
                        .gantt-pro-shell rect.calendarTopLine {
                          fill: transparent !important;
                        }
                        ` : ''}
                        /* Hide native vertical lines because they skip at low zoom, we injected custom perfect lines */
                        .gantt-pro-shell .gridTick {
                          display: none !important;
                        }
                      `}</style>
                      <Gantt
                        tasks={mapped}
                        viewMode={view}
                        listCellWidth=""
                        columnWidth={columnWidth}
                        rowHeight={rowHeight}
                        headerHeight={HEADER_HEIGHT}
                        barBackgroundColor={"transparent"}
                        barBackgroundSelectedColor={"transparent"}
                        barProgressColor={"transparent"}
                        barProgressSelectedColor={"transparent"}
                        projectBackgroundColor={"transparent"}
                        projectBackgroundSelectedColor={"transparent"}
                        projectProgressColor={"transparent"}
                        projectProgressSelectedColor={"transparent"}
                        arrowColor={arrowColor}
                        todayColor="transparent"
                        TooltipContent={({ task }) => {
                          return (
                            <div className="bg-popover text-popover-foreground px-3 py-2 rounded-md shadow-md text-sm border">
                              <div className="font-semibold">{task.name}</div>
                              <div className="text-xs text-muted-foreground mt-1">
                                {task.start.toLocaleDateString()} - {task.end.toLocaleDateString()}
                              </div>
                            </div>
                          );
                        }}
                        onDateChange={(t) => {
                          if (syntheticIds.has(t.id)) {
                            toast.info("Set start and end dates first");
                            return false;
                          }
                          if (parentIds.has(t.id)) {
                            toast.info("Parent dates roll up from sub-tasks");
                            return false;
                          }

                          const preds = deps.filter((d) => d.task_id === t.id);
                          for (const p of preds) {
                            const pTask = tasks.find((x) => x.id === p.depends_on_task_id);
                            if (pTask && pTask.end_date) {
                              const pEnd = parseDate(pTask.end_date);
                              if (t.start < pEnd) {
                                toast.error(`Cannot start before predecessor "${pTask.title}" finishes (${fmtDate(pTask.end_date)})`);
                                return false;
                              }
                            }
                          }
                          
                          const succs = deps.filter((d) => d.depends_on_task_id === t.id);
                          for (const s of succs) {
                            const sTask = tasks.find((x) => x.id === s.task_id);
                            if (sTask && sTask.start_date) {
                              const sStart = parseDate(sTask.start_date);
                              if (t.end > sStart) {
                                toast.error(`Cannot finish after successor "${sTask.title}" starts (${fmtDate(sTask.start_date)})`);
                                return false;
                              }
                            }
                          }

                          dateMut.mutate(t);
                          return true;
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
                        onDoubleClick={(t) => onTaskClick?.(t.id)}
                      />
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
  width,
  rowHeight,
  scrollRef,
  onScroll,
  onDragEnd,
  onClick,
}: {
  rows: OrderedTask[];
  parentIds: Set<string>;
  width: number;
  rowHeight: number;
  scrollRef: React.RefObject<HTMLDivElement>;
  onScroll: (e: React.UIEvent<HTMLDivElement>) => void;
  onDragEnd: (e: any) => void;
  onClick: (id: string) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );

  return (
    <div
      className="shrink-0 border-r-2 border-border bg-muted/30 flex flex-col"
      style={{ width }}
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
      <div 
        className="flex-1 overflow-y-auto overflow-x-hidden relative wbs-scroll-wrapper"
        ref={scrollRef}
        onScroll={onScroll}
      >
        <style>{`
          /* Hide scrollbar on the WBS pane so it looks clean, but still scrollable via wheel or sync */
          .wbs-scroll-wrapper::-webkit-scrollbar {
            display: none;
          }
          .wbs-scroll-wrapper {
            -ms-overflow-style: none;
            scrollbar-width: none;
          }
        `}</style>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={rows.map((r) => r.id)} strategy={verticalListSortingStrategy}>
            <div className="pb-[200px]">
              {rows.map((r) => (
                <WbsRow
                  key={r.id}
                  row={r}
                  isParent={parentIds.has(r.id)}
                  depth={r.depth}
                  rowHeight={rowHeight}
                  onClick={() => onClick(r.id)}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      </div>
    </div>
  );
}

function WbsRow({
  row,
  isParent,
  depth,
  rowHeight,
  onClick,
}: {
  row: OrderedTask;
  isParent: boolean;
  depth: number;
  rowHeight: number;
  onClick: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: row.id });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    height: rowHeight,
    opacity: isDragging ? 0.5 : 1,
  };
  const isChild = !!row.parent_task_id;
  return (
    <div
      ref={setNodeRef}
      style={{ ...style, backgroundColor: row.rowBg }}
      className={`group grid ${ROW_GRID} items-center px-2 gap-2 border-b text-sm hover:brightness-95 cursor-pointer`}
      onClick={onClick}
    >
      <button
        type="button"
        className="p-1 text-muted-foreground hover:text-foreground cursor-grab touch-none justify-self-center opacity-30 group-hover:opacity-100 transition-opacity"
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
            : depth > 0
              ? "text-muted-foreground"
              : "text-foreground")
        }
        style={{ paddingLeft: depth > 0 ? `${depth * 20}px` : 0 }}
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
