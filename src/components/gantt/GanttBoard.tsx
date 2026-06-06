import { useMemo, useState, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, ChevronDown, Flag, AlertTriangle, GripVertical, Plus } from "lucide-react";
import { toast } from "sonner";


import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { TaskFormDialog } from "@/components/tasks/TaskFormDialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

type DbTask = {
  id: string;
  project_id: string;
  title: string;
  status: string;
  progress: number | null;
  start_date: string | null;
  end_date: string | null;
  actual_end_date: string | null;
  parent_task_id: string | null;
};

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
  probability: number;
  impact: number;
  status: string;
  due_date: string | null;
  owner_id: string | null;
  mitigation_plan: string | null;
};

type Profile = { id: string; full_name: string | null; email: string | null };
type Zoom = "day" | "week" | "month";

const ROW_H = 36;
const LEFT_W = 520;
const HEADER_H = 56;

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

function parseDate(s: string | null): Date | null {
  if (!s) return null;
  const d = new Date(`${s}T00:00:00`);
  return isNaN(d.getTime()) ? null : d;
}

function toISODate(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function daysBetween(a: Date, b: Date) {
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function startOfWeek(d: Date) {
  const x = new Date(d);
  const day = x.getDay();
  x.setDate(x.getDate() - day);
  return x;
}

function startOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

const ZOOM_DAY_WIDTH: Record<Zoom, number> = {
  day: 32,
  week: 14,
  month: 6,
};

const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

type TreeNode = DbTask & { children: TreeNode[]; depth: number };

function buildTree(tasks: DbTask[]): TreeNode[] {
  const map = new Map<string, TreeNode>();
  for (const t of tasks) map.set(t.id, { ...t, children: [], depth: 0 });
  const roots: TreeNode[] = [];
  for (const t of tasks) {
    const node = map.get(t.id)!;
    if (t.parent_task_id && map.has(t.parent_task_id)) {
      const p = map.get(t.parent_task_id)!;
      node.depth = p.depth + 1;
      p.children.push(node);
    } else {
      roots.push(node);
    }
  }
  // re-walk to fix depth for grandchildren
  const fix = (n: TreeNode, d: number) => {
    n.depth = d;
    n.children.forEach((c) => fix(c, d + 1));
  };
  roots.forEach((r) => fix(r, 0));
  return roots;
}

function flatten(
  roots: TreeNode[],
  collapsed: Set<string>,
): TreeNode[] {
  const out: TreeNode[] = [];
  const walk = (n: TreeNode) => {
    out.push(n);
    if (!collapsed.has(n.id)) n.children.forEach(walk);
  };
  roots.forEach(walk);
  return out;
}

export function GanttBoard({ projectId }: { projectId: string }) {
  const tasksKey = ["gantt-tasks", projectId] as const;
  const issuesKey = ["gantt-issues", projectId] as const;
  const risksKey = ["gantt-risks", projectId] as const;
  const { user } = useAuth();

  const [zoom, setZoom] = useState<Zoom>("week");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [addingChildFor, setAddingChildFor] = useState<TreeNode | null>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);

  const { data: tasks = [], isLoading } = useQuery<DbTask[]>({
    queryKey: tasksKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tasks")
        .select(
          "id, project_id, title, status, progress, start_date, end_date, actual_end_date, parent_task_id",
        )
        .eq("project_id", projectId)
        .order("sort_order", { ascending: true, nullsFirst: false } as any)
        .order("position", { ascending: true });
      if (error) throw error;
      return (data ?? []) as DbTask[];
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
        .select("id, title, probability, impact, status, due_date, owner_id, mitigation_plan")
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
        new Set(
          [
            ...issues.map((i) => i.assignee_id),
            ...risks.map((r) => r.owner_id),
          ].filter(Boolean) as string[],
        ),
      ),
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

  const tree = useMemo(() => buildTree(tasks), [tasks]);
  const visible = useMemo(() => flatten(tree, collapsed), [tree, collapsed]);

  // Compute date range
  const { rangeStart, rangeEnd, totalDays } = useMemo(() => {
    const dates: Date[] = [];
    for (const t of tasks) {
      const s = parseDate(t.start_date);
      const e = parseDate(t.end_date);
      const a = parseDate(t.actual_end_date);
      if (s) dates.push(s);
      if (e) dates.push(e);
      if (a) dates.push(a);
    }
    for (const i of issues) {
      const d = parseDate(i.due_date);
      if (d) dates.push(d);
    }
    for (const r of risks) {
      const d = parseDate(r.due_date);
      if (d) dates.push(d);
    }
    if (dates.length === 0) {
      const today = new Date();
      const start = addDays(today, -14);
      const end = addDays(today, 30);
      return {
        rangeStart: start,
        rangeEnd: end,
        totalDays: daysBetween(start, end) + 1,
      };
    }
    let min = dates[0];
    let max = dates[0];
    for (const d of dates) {
      if (d < min) min = d;
      if (d > max) max = d;
    }
    const start = addDays(startOfWeek(min), -7);
    const end = addDays(max, 14);
    return {
      rangeStart: start,
      rangeEnd: end,
      totalDays: daysBetween(start, end) + 1,
    };
  }, [tasks, issues, risks]);

  const dayWidth = ZOOM_DAY_WIDTH[zoom];
  const canvasWidth = totalDays * dayWidth;

  // Sync vertical scroll between left and right panes
  useEffect(() => {
    const left = leftRef.current;
    const right = rightRef.current;
    if (!left || !right) return;
    let syncing = false;
    const onLeft = () => {
      if (syncing) return;
      syncing = true;
      right.scrollTop = left.scrollTop;
      syncing = false;
    };
    const onRight = () => {
      if (syncing) return;
      syncing = true;
      left.scrollTop = right.scrollTop;
      syncing = false;
    };
    left.addEventListener("scroll", onLeft);
    right.addEventListener("scroll", onRight);
    return () => {
      left.removeEventListener("scroll", onLeft);
      right.removeEventListener("scroll", onRight);
    };
  }, []);

  // Build top-axis header cells
  const headerCells = useMemo(() => {
    type Cell = { label: string; offsetDays: number; spanDays: number };
    const primary: Cell[] = [];
    const secondary: Cell[] = [];

    if (zoom === "day") {
      // primary: months. secondary: days
      let cursor = new Date(rangeStart);
      while (cursor <= rangeEnd) {
        const monthStart = cursor < rangeStart ? rangeStart : cursor;
        const nextMonth = startOfMonth(addDays(startOfMonth(cursor), 32));
        const cellEnd = nextMonth > rangeEnd ? rangeEnd : addDays(nextMonth, -1);
        primary.push({
          label: `${MONTH_NAMES[cursor.getMonth()]} ${cursor.getFullYear()}`,
          offsetDays: daysBetween(rangeStart, monthStart),
          spanDays: daysBetween(monthStart, cellEnd) + 1,
        });
        cursor = nextMonth;
      }
      for (let i = 0; i < totalDays; i++) {
        const d = addDays(rangeStart, i);
        secondary.push({
          label: String(d.getDate()),
          offsetDays: i,
          spanDays: 1,
        });
      }
    } else if (zoom === "week") {
      // primary: months. secondary: week start dates
      let cursor = new Date(rangeStart);
      while (cursor <= rangeEnd) {
        const monthStart = cursor < rangeStart ? rangeStart : cursor;
        const nextMonth = startOfMonth(addDays(startOfMonth(cursor), 32));
        const cellEnd = nextMonth > rangeEnd ? rangeEnd : addDays(nextMonth, -1);
        primary.push({
          label: `${MONTH_NAMES[cursor.getMonth()]} ${cursor.getFullYear()}`,
          offsetDays: daysBetween(rangeStart, monthStart),
          spanDays: daysBetween(monthStart, cellEnd) + 1,
        });
        cursor = nextMonth;
      }
      let wk = startOfWeek(rangeStart);
      while (wk <= rangeEnd) {
        const off = daysBetween(rangeStart, wk);
        secondary.push({
          label: `${MONTH_NAMES[wk.getMonth()]} ${wk.getDate()}`,
          offsetDays: Math.max(0, off),
          spanDays: 7,
        });
        wk = addDays(wk, 7);
      }
    } else {
      // month: primary years, secondary months
      const years = new Set<number>();
      let c = new Date(rangeStart);
      while (c <= rangeEnd) {
        years.add(c.getFullYear());
        c = addDays(c, 30);
      }
      for (const y of Array.from(years).sort()) {
        const ys = new Date(y, 0, 1);
        const ye = new Date(y, 11, 31);
        const cs = ys < rangeStart ? rangeStart : ys;
        const ce = ye > rangeEnd ? rangeEnd : ye;
        primary.push({
          label: String(y),
          offsetDays: daysBetween(rangeStart, cs),
          spanDays: daysBetween(cs, ce) + 1,
        });
      }
      let m = startOfMonth(rangeStart);
      while (m <= rangeEnd) {
        const ms = m < rangeStart ? rangeStart : m;
        const next = startOfMonth(addDays(startOfMonth(m), 32));
        const me = next > rangeEnd ? rangeEnd : addDays(next, -1);
        secondary.push({
          label: MONTH_NAMES[m.getMonth()],
          offsetDays: daysBetween(rangeStart, ms),
          spanDays: daysBetween(ms, me) + 1,
        });
        m = next;
      }
    }
    return { primary, secondary };
  }, [zoom, rangeStart, rangeEnd, totalDays]);

  // todayOffset
  const todayOffset = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (today < rangeStart || today > rangeEnd) return null;
    return daysBetween(rangeStart, today);
  }, [rangeStart, rangeEnd]);




  // ---- Mutations: persist drag changes ---------------------------------
  const qc = useQueryClient();

  const updateDatesMutation = useMutation({
    mutationFn: async (
      updates: { id: string; start_date: string; end_date: string }[],
    ) => {
      for (const u of updates) {
        const { error } = await supabase
          .from("tasks")
          .update({ start_date: u.start_date, end_date: u.end_date })
          .eq("id", u.id);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: tasksKey });
      qc.invalidateQueries({ queryKey: ["tasks", projectId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to update dates"),
  });

  const updateSortOrderMutation = useMutation({
    mutationFn: async (updates: { id: string; sort_order: number }[]) => {
      for (const u of updates) {
        const { error } = await supabase
          .from("tasks")
          .update({ sort_order: u.sort_order } as any)
          .eq("id", u.id);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: tasksKey });
      qc.invalidateQueries({ queryKey: ["tasks", projectId] });
      qc.invalidateQueries({ queryKey: ["child-tasks"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to reorder"),
  });

  // Map task id -> [self, ...all descendant ids]
  const descendantsMap = useMemo(() => {
    const m = new Map<string, string[]>();
    const collect = (n: TreeNode): string[] => {
      const ids: string[] = [n.id];
      for (const c of n.children) ids.push(...collect(c));
      m.set(n.id, ids);
      return ids;
    };
    tree.forEach(collect);
    return m;
  }, [tree]);

  // ---- Horizontal drag: move bar, or resize left/right edge --------------
  type HMode = "move" | "resize-l" | "resize-r";
  const [hDrag, setHDrag] = useState<{
    id: string;
    mode: HMode;
    deltaDays: number;
  } | null>(null);
  const hDragRef = useRef<{
    id: string;
    mode: HMode;
    startX: number;
    ids: string[];
  } | null>(null);

  const startHDrag = (
    e: React.PointerEvent,
    task: TreeNode,
    mode: HMode,
  ) => {
    if (!task.start_date || !task.end_date) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    // Only "move" cascades to descendants; resizing only affects this bar.
    const ids =
      mode === "move" ? (descendantsMap.get(task.id) ?? [task.id]) : [task.id];
    hDragRef.current = { id: task.id, mode, startX: e.clientX, ids };
    setHDrag({ id: task.id, mode, deltaDays: 0 });
  };

  const onBarPointerDown = (e: React.PointerEvent, task: TreeNode) =>
    startHDrag(e, task, "move");
  const onResizeLeftDown = (e: React.PointerEvent, task: TreeNode) =>
    startHDrag(e, task, "resize-l");
  const onResizeRightDown = (e: React.PointerEvent, task: TreeNode) =>
    startHDrag(e, task, "resize-r");

  const onBarPointerMove = (e: React.PointerEvent) => {
    const s = hDragRef.current;
    if (!s) return;
    const deltaDays = Math.round((e.clientX - s.startX) / dayWidth);
    setHDrag({ id: s.id, mode: s.mode, deltaDays });
  };

  const onBarPointerUp = (e: React.PointerEvent) => {
    const s = hDragRef.current;
    if (!s) return;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
    const deltaDays = Math.round((e.clientX - s.startX) / dayWidth);
    hDragRef.current = null;
    setHDrag(null);
    if (deltaDays === 0) return;
    const updates: { id: string; start_date: string; end_date: string }[] = [];
    for (const id of s.ids) {
      const t = tasks.find((x) => x.id === id);
      if (!t) continue;
      const ns = parseDate(t.start_date);
      const ne = parseDate(t.end_date);
      if (!ns || !ne) continue;
      let newStart = ns;
      let newEnd = ne;
      if (s.mode === "move") {
        newStart = addDays(ns, deltaDays);
        newEnd = addDays(ne, deltaDays);
      } else if (s.mode === "resize-l") {
        newStart = addDays(ns, deltaDays);
        if (newStart > newEnd) newStart = newEnd;
      } else {
        newEnd = addDays(ne, deltaDays);
        if (newEnd < newStart) newEnd = newStart;
      }
      updates.push({
        id,
        start_date: toISODate(newStart),
        end_date: toISODate(newEnd),
      });
    }
    if (updates.length) updateDatesMutation.mutate(updates);
  };

  const draggingIds = useMemo(() => {
    if (!hDrag) return null;
    if (hDrag.mode === "move")
      return new Set(descendantsMap.get(hDrag.id) ?? [hDrag.id]);
    return new Set([hDrag.id]);
  }, [hDrag, descendantsMap]);

  // ---- Vertical drag (reorder within siblings) -------------------------
  const topLevel = tree;

  // Returns the sibling TreeNodes of a task (same parent, or roots if top-level).
  const siblingsOf = (task: TreeNode): TreeNode[] => {
    if (!task.parent_task_id) return topLevel;
    const find = (nodes: TreeNode[]): TreeNode | null => {
      for (const n of nodes) {
        if (n.id === task.parent_task_id) return n;
        const r = find(n.children);
        if (r) return r;
      }
      return null;
    };
    return find(topLevel)?.children ?? [];
  };

  const [vDrag, setVDrag] = useState<{
    id: string;
    siblingIds: string[];
    overIdx: number;
  } | null>(null);
  const vDragRef = useRef<{
    id: string;
    siblingIds: string[];
    fromIdx: number;
  } | null>(null);

  const onRowHandleDown = (e: React.PointerEvent, task: TreeNode) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const siblings = siblingsOf(task);
    const siblingIds = siblings.map((s) => s.id);
    const fromIdx = siblingIds.indexOf(task.id);
    vDragRef.current = { id: task.id, siblingIds, fromIdx };
    setVDrag({ id: task.id, siblingIds, overIdx: fromIdx });
  };

  const onRowHandleMove = (e: React.PointerEvent) => {
    const s = vDragRef.current;
    if (!s || !leftRef.current) return;
    const rect = leftRef.current.getBoundingClientRect();
    const y = e.clientY - rect.top + leftRef.current.scrollTop;
    // Restrict drop slots to sibling rows only (constrained to same parent).
    const rowTops = s.siblingIds.map((id) => {
      const idx = visible.findIndex((v) => v.id === id);
      return idx * ROW_H;
    });
    let idx = s.siblingIds.length;
    for (let i = 0; i < rowTops.length; i++) {
      if (y < rowTops[i] + ROW_H / 2) {
        idx = i;
        break;
      }
    }
    setVDrag({ id: s.id, siblingIds: s.siblingIds, overIdx: idx });
  };

  const onRowHandleUp = (e: React.PointerEvent) => {
    const s = vDragRef.current;
    const over = vDrag?.overIdx ?? null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
    vDragRef.current = null;
    setVDrag(null);
    if (!s || over === null) return;
    const fromIdx = s.fromIdx;
    if (over === fromIdx || over === fromIdx + 1) return;
    const ids = [...s.siblingIds];
    const [moved] = ids.splice(fromIdx, 1);
    const insertAt = over > fromIdx ? over - 1 : over;
    ids.splice(insertAt, 0, moved);
    const updates = ids.map((id, i) => ({ id, sort_order: (i + 1) * 1000 }));
    updateSortOrderMutation.mutate(updates);
  };

  const toggleCollapse = (id: string) => {
    setCollapsed((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };



  if (isLoading) {
    return (
      <div className="text-sm text-muted-foreground py-10 text-center">
        Loading timeline…
      </div>
    );
  }

  const totalContentRows = visible.length + issues.length + risks.length;
  const contentHeight = totalContentRows * ROW_H;

  return (
    <TooltipProvider delayDuration={150}>
      <div className="space-y-3">
        {/* Toolbar */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-6 rounded-sm bg-primary/70" />
              <span>Planned task</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-6 rounded-sm bg-emerald-500/80" />
              <span>Actual end</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Flag className="size-3.5 text-red-600" />
              <span>Open issue</span>
            </div>
            <div className="flex items-center gap-1.5">
              <AlertTriangle className="size-3.5 text-amber-500" />
              <span>Active risk</span>
            </div>
          </div>
          <ToggleGroup
            type="single"
            value={zoom}
            onValueChange={(v) => v && setZoom(v as Zoom)}
            size="sm"
            variant="outline"
          >
            <ToggleGroupItem value="day" className="text-xs px-3">Day</ToggleGroupItem>
            <ToggleGroupItem value="week" className="text-xs px-3">Week</ToggleGroupItem>
            <ToggleGroupItem value="month" className="text-xs px-3">Month</ToggleGroupItem>
          </ToggleGroup>
        </div>

        <div className="rounded-xl border bg-card overflow-hidden">
          <div className="flex" style={{ height: 600 }}>
            {/* LEFT PANE */}
            <div
              className="border-r bg-surface-muted/30 flex flex-col"
              style={{ width: LEFT_W, minWidth: LEFT_W }}
            >
              {/* Header */}
              <div
                className="grid border-b bg-muted/40 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                style={{
                  gridTemplateColumns: "1fr 90px 90px 90px",
                  height: HEADER_H,
                }}
              >
                <div className="flex items-center px-3">Task Name</div>
                <div className="flex items-center px-2">Start</div>
                <div className="flex items-center px-2">End</div>
                <div className="flex items-center px-2">Actual End</div>
              </div>
              {/* Body */}
              <div
                ref={leftRef}
                className="overflow-y-auto flex-1 relative"
                onPointerMove={onRowHandleMove}
              >
                <div style={{ height: contentHeight }}>
                  {visible.map((t) => {
                    const hasChildren = t.children.length > 0;
                    const isCollapsed = collapsed.has(t.id);
                    const isTopLevel = t.depth === 0;
                    return (
                      <div
                        key={t.id}
                        className={cn(
                          "group grid items-center border-b text-sm hover:bg-muted/40",
                          vDrag?.id === t.id && "opacity-40",
                        )}
                        style={{
                          gridTemplateColumns: "1fr 90px 90px 90px",
                          height: ROW_H,
                        }}
                      >
                        <div
                          className="flex items-center gap-1 px-3 truncate"
                          style={{ paddingLeft: 4 + t.depth * 18 }}
                        >
                          <button
                            type="button"
                            onPointerDown={(e) => onRowHandleDown(e, t)}
                            onPointerUp={onRowHandleUp}
                            className="size-4 inline-flex items-center justify-center text-muted-foreground hover:text-foreground cursor-grab active:cursor-grabbing touch-none"
                            aria-label="Reorder"
                            title="Drag to reorder within siblings"
                          >
                            <GripVertical className="size-3.5" />
                          </button>
                          {hasChildren ? (
                            <button
                              type="button"
                              onClick={() => toggleCollapse(t.id)}
                              className="size-4 inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
                              aria-label={isCollapsed ? "Expand" : "Collapse"}
                            >
                              {isCollapsed ? (
                                <ChevronRight className="size-3.5" />
                              ) : (
                                <ChevronDown className="size-3.5" />
                              )}
                            </button>
                          ) : (
                            <span className="size-4 inline-block" />
                          )}
                          <span
                            className={cn(
                              "truncate flex-1 min-w-0",
                              hasChildren && "font-semibold",
                            )}
                            title={t.title}
                          >
                            {t.title}
                          </span>
                          {isTopLevel && (
                            <button
                              type="button"
                              onClick={() => setAddingChildFor(t)}
                              className="size-5 inline-flex items-center justify-center text-muted-foreground hover:text-primary rounded opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                              aria-label="Add sub-task"
                              title="Add sub-task"
                            >
                              <Plus className="size-3.5" />
                            </button>
                          )}
                        </div>
                        <div className="px-2 text-xs text-muted-foreground tabular-nums">
                          {t.start_date ?? "—"}
                        </div>
                        <div className="px-2 text-xs text-muted-foreground tabular-nums">
                          {t.end_date ?? "—"}
                        </div>
                        <div className="px-2 text-xs tabular-nums">
                          {t.actual_end_date ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                              {t.actual_end_date}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {/* Drop indicator for sibling-scoped vertical reorder */}
                  {vDrag && (() => {
                    const ids = vDrag.siblingIds;
                    if (ids.length === 0) return null;
                    let topPx: number;
                    if (vDrag.overIdx >= ids.length) {
                      const lastId = ids[ids.length - 1];
                      const idx = visible.findIndex((v) => v.id === lastId);
                      topPx = (idx + 1) * ROW_H;
                    } else {
                      const id = ids[vDrag.overIdx];
                      const idx = visible.findIndex((v) => v.id === id);
                      topPx = idx * ROW_H;
                    }
                    return (
                      <div
                        className="absolute left-0 right-0 h-0.5 bg-primary pointer-events-none z-30"
                        style={{ top: topPx }}
                      />
                    );
                  })()}
                  {issues.map((i) => (
                    <div
                      key={`i-${i.id}`}
                      className="grid items-center border-b text-sm hover:bg-muted/40"
                      style={{
                        gridTemplateColumns: "1fr 90px 90px 90px",
                        height: ROW_H,
                      }}
                    >
                      <div className="flex items-center gap-2 px-3 truncate">
                        <Flag className="size-3.5 text-red-600 shrink-0" />
                        <span className="text-[10px] font-bold text-red-600 tracking-wider">
                          ISSUE
                        </span>
                        <span className="truncate" title={i.title}>
                          {i.title}
                        </span>
                      </div>
                      <div className="px-2 text-xs text-muted-foreground tabular-nums">—</div>
                      <div className="px-2 text-xs text-muted-foreground tabular-nums">
                        {i.due_date ?? "—"}
                      </div>
                      <div className="px-2 text-xs text-muted-foreground">—</div>
                    </div>
                  ))}
                  {risks.map((r) => (
                    <div
                      key={`r-${r.id}`}
                      className="grid items-center border-b text-sm hover:bg-muted/40"
                      style={{
                        gridTemplateColumns: "1fr 90px 90px 90px",
                        height: ROW_H,
                      }}
                    >
                      <div className="flex items-center gap-2 px-3 truncate">
                        <AlertTriangle className="size-3.5 text-amber-500 shrink-0" />
                        <span className="text-[10px] font-bold text-amber-600 tracking-wider">
                          RISK
                        </span>
                        <span className="truncate" title={r.title}>
                          {r.title}
                        </span>
                      </div>
                      <div className="px-2 text-xs text-muted-foreground tabular-nums">—</div>
                      <div className="px-2 text-xs text-muted-foreground tabular-nums">
                        {r.due_date ?? "—"}
                      </div>
                      <div className="px-2 text-xs text-muted-foreground">—</div>
                    </div>
                  ))}
                  {totalContentRows === 0 && (
                    <div className="px-3 py-10 text-center text-sm text-muted-foreground">
                      No tasks yet.
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* RIGHT PANE */}
            <div ref={rightRef} className="flex-1 overflow-auto relative">
              <div style={{ width: canvasWidth, minWidth: "100%" }}>
                {/* Header */}
                <div
                  className="sticky top-0 z-20 bg-muted/40 border-b"
                  style={{ height: HEADER_H }}
                >
                  {/* primary row */}
                  <div className="relative border-b" style={{ height: HEADER_H / 2 }}>
                    {headerCells.primary.map((c, idx) => (
                      <div
                        key={`p-${idx}`}
                        className="absolute top-0 bottom-0 border-r flex items-center justify-center text-[11px] font-semibold text-foreground/80"
                        style={{
                          left: c.offsetDays * dayWidth,
                          width: c.spanDays * dayWidth,
                        }}
                      >
                        {c.label}
                      </div>
                    ))}
                  </div>
                  {/* secondary row */}
                  <div className="relative" style={{ height: HEADER_H / 2 }}>
                    {headerCells.secondary.map((c, idx) => (
                      <div
                        key={`s-${idx}`}
                        className="absolute top-0 bottom-0 border-r flex items-center justify-center text-[10px] text-muted-foreground"
                        style={{
                          left: c.offsetDays * dayWidth,
                          width: c.spanDays * dayWidth,
                        }}
                      >
                        {c.label}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Body canvas */}
                <div
                  className="relative"
                  style={{ height: contentHeight, width: canvasWidth }}
                >
                  {/* vertical grid lines (secondary cells) */}
                  {headerCells.secondary.map((c, idx) => (
                    <div
                      key={`grid-${idx}`}
                      className="absolute top-0 bottom-0 border-r border-border/40"
                      style={{ left: (c.offsetDays + c.spanDays) * dayWidth - 1 }}
                    />
                  ))}
                  {/* horizontal row lines */}
                  {Array.from({ length: totalContentRows }).map((_, idx) => (
                    <div
                      key={`row-${idx}`}
                      className="absolute left-0 right-0 border-b border-border/40"
                      style={{ top: (idx + 1) * ROW_H - 1, height: 0 }}
                    />
                  ))}
                  {/* today line */}
                  {todayOffset !== null && (
                    <div
                      className="absolute top-0 bottom-0 w-px bg-red-500/70 z-10"
                      style={{ left: todayOffset * dayWidth }}
                    >
                      <div className="absolute -top-1 -left-1 size-2 rounded-full bg-red-500" />
                    </div>
                  )}

                  {/* Task bars */}
                  {visible.map((t, rowIdx) => {
                    const s = parseDate(t.start_date);
                    const e = parseDate(t.end_date);
                    const a = parseDate(t.actual_end_date);
                    const hasChildren = t.children.length > 0;
                    if (!s || !e) return null;
                    const startOff = Math.max(0, daysBetween(rangeStart, s));
                    const endOff = Math.max(startOff + 1, daysBetween(rangeStart, e) + 1);
                    const isThisDragging = !!hDrag && draggingIds?.has(t.id);
                    const delta = hDrag?.deltaDays ?? 0;
                    let leftOffPx = 0;
                    let widthDeltaPx = 0;
                    if (isThisDragging && hDrag) {
                      if (hDrag.mode === "move") {
                        leftOffPx = delta * dayWidth;
                      } else if (hDrag.mode === "resize-l") {
                        leftOffPx = delta * dayWidth;
                        widthDeltaPx = -delta * dayWidth;
                      } else if (hDrag.mode === "resize-r") {
                        widthDeltaPx = delta * dayWidth;
                      }
                    }
                    const left = startOff * dayWidth + leftOffPx;
                    const width = Math.max(
                      4,
                      (endOff - startOff) * dayWidth + widthDeltaPx,
                    );
                    const top = rowIdx * ROW_H + 6;
                    const barH = ROW_H - 14;
                    const progress = Math.max(0, Math.min(100, t.progress ?? 0));
                    const isDragging = hDrag?.id === t.id;
                    return (
                      <div key={`bar-${t.id}`}>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <div
                              className={cn(
                                "absolute rounded-md shadow-sm select-none touch-none group",
                                hasChildren
                                  ? "bg-foreground/80 border border-foreground"
                                  : "bg-primary/30 border border-primary/60",
                                isDragging && "ring-2 ring-primary z-20",
                              )}
                              style={{ left, width, top, height: barH }}
                            >
                              {/* Move handle (center) */}
                              <div
                                onPointerDown={(ev) => onBarPointerDown(ev, t)}
                                onPointerMove={onBarPointerMove}
                                onPointerUp={onBarPointerUp}
                                className="absolute inset-x-1.5 inset-y-0 cursor-grab active:cursor-grabbing"
                              />
                              {!hasChildren && (
                                <div
                                  className="h-full rounded-md bg-primary pointer-events-none"
                                  style={{ width: `${progress}%` }}
                                />
                              )}
                              {hasChildren && (
                                <>
                                  <div className="absolute left-0 bottom-0 size-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[6px] border-t-foreground pointer-events-none" />
                                  <div className="absolute right-0 bottom-0 size-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[6px] border-t-foreground pointer-events-none" />
                                </>
                              )}
                              {/* Resize handles — disabled for parent tasks (dates are auto-rolled up) */}
                              {!hasChildren && (
                                <>
                                  <div
                                    onPointerDown={(ev) => onResizeLeftDown(ev, t)}
                                    onPointerMove={onBarPointerMove}
                                    onPointerUp={onBarPointerUp}
                                    className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize bg-foreground/40 opacity-0 group-hover:opacity-100 rounded-l-md z-10"
                                    title="Drag to change start date"
                                  />
                                  <div
                                    onPointerDown={(ev) => onResizeRightDown(ev, t)}
                                    onPointerMove={onBarPointerMove}
                                    onPointerUp={onBarPointerUp}
                                    className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize bg-foreground/40 opacity-0 group-hover:opacity-100 rounded-r-md z-10"
                                    title="Drag to change end date"
                                  />
                                </>
                              )}
                              {isDragging && hDrag && hDrag.deltaDays !== 0 && (
                                <div className="absolute -top-5 left-0 text-[10px] font-semibold text-primary bg-background border rounded px-1 pointer-events-none whitespace-nowrap z-20">
                                  {hDrag.mode === "resize-l"
                                    ? "start "
                                    : hDrag.mode === "resize-r"
                                      ? "end "
                                      : ""}
                                  {hDrag.deltaDays > 0 ? "+" : ""}
                                  {hDrag.deltaDays}d
                                </div>
                              )}
                            </div>
                          </TooltipTrigger>
                          <TooltipContent side="top" className="bg-popover text-popover-foreground border">
                            <div className="text-xs">
                              <div className="font-semibold">{t.title}</div>
                              <div className="text-[11px] text-muted-foreground mt-0.5">
                                {t.start_date} → {t.end_date}
                              </div>
                              <div className="text-[11px] mt-0.5">
                                Progress: {progress}% · Status: {t.status}
                              </div>
                            </div>
                          </TooltipContent>
                        </Tooltip>
                        {a && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <div
                                className="absolute z-10"
                                style={{
                                  left: daysBetween(rangeStart, a) * dayWidth - 6,
                                  top: rowIdx * ROW_H + ROW_H / 2 - 6,
                                  width: 12,
                                  height: 12,
                                }}
                              >
                                <div className="size-3 rotate-45 bg-emerald-500 border border-emerald-700" />
                              </div>
                            </TooltipTrigger>
                            <TooltipContent side="top" className="bg-popover text-popover-foreground border">
                              <div className="text-xs">
                                <div className="font-semibold text-emerald-600">Actual end</div>
                                <div className="text-[11px]">{t.actual_end_date}</div>
                              </div>
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    );
                  })}

                  {/* Issue markers */}
                  {issues.map((i, idx) => {
                    const d = parseDate(i.due_date);
                    if (!d) return null;
                    const rowIdx = visible.length + idx;
                    const left = daysBetween(rangeStart, d) * dayWidth;
                    const top = rowIdx * ROW_H + ROW_H / 2;
                    const color = SEVERITY_COLOR[i.severity] ?? "#dc2626";
                    const assignee = i.assignee_id
                      ? profileById.get(i.assignee_id)
                      : null;
                    const assigneeName =
                      assignee?.full_name || assignee?.email || "Unassigned";
                    return (
                      <Tooltip key={`issue-${i.id}`}>
                        <TooltipTrigger asChild>
                          <div
                            className="absolute z-10 flex items-center justify-center"
                            style={{
                              left: left - 10,
                              top: top - 10,
                              width: 20,
                              height: 20,
                            }}
                          >
                            <Flag
                              className="size-5 drop-shadow"
                              style={{ color, fill: color }}
                            />
                          </div>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="bg-popover text-popover-foreground border max-w-xs">
                          <div className="text-xs">
                            <div className="text-[10px] font-bold text-red-600 tracking-wider">
                              ISSUE
                            </div>
                            <div className="font-semibold">{i.title}</div>
                            <div className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-[11px]">
                              <span className="text-muted-foreground">Severity</span>
                              <span style={{ color }}>{i.severity}</span>
                              <span className="text-muted-foreground">Due</span>
                              <span>{i.due_date}</span>
                              <span className="text-muted-foreground">Assignee</span>
                              <span>{assigneeName}</span>
                            </div>
                          </div>
                        </TooltipContent>
                      </Tooltip>
                    );
                  })}

                  {/* Risk markers */}
                  {risks.map((r, idx) => {
                    const d = parseDate(r.due_date);
                    if (!d) return null;
                    const rowIdx = visible.length + issues.length + idx;
                    const left = daysBetween(rangeStart, d) * dayWidth;
                    const top = rowIdx * ROW_H + ROW_H / 2;
                    const score = (r.probability ?? 0) * (r.impact ?? 0);
                    const sev = riskSeverity(score);
                    const owner = r.owner_id ? profileById.get(r.owner_id) : null;
                    const ownerName =
                      owner?.full_name || owner?.email || "Unassigned";
                    const plan = r.mitigation_plan ?? "";
                    const planSummary =
                      plan.length > 140 ? `${plan.slice(0, 140)}…` : plan;
                    return (
                      <Tooltip key={`risk-${r.id}`}>
                        <TooltipTrigger asChild>
                          <div
                            className="absolute z-10 flex items-center justify-center"
                            style={{
                              left: left - 10,
                              top: top - 10,
                              width: 20,
                              height: 20,
                            }}
                          >
                            <AlertTriangle
                              className="size-5 drop-shadow"
                              style={{ color: sev.color, fill: sev.color }}
                            />
                          </div>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="bg-popover text-popover-foreground border max-w-xs">
                          <div className="text-xs">
                            <div
                              className="text-[10px] font-bold tracking-wider"
                              style={{ color: sev.color }}
                            >
                              RISK
                            </div>
                            <div className="font-semibold">{r.title}</div>
                            <div className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-[11px]">
                              <span className="text-muted-foreground">Score</span>
                              <span>
                                <span
                                  className="inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold text-white"
                                  style={{ backgroundColor: sev.color }}
                                >
                                  {sev.label} · {score}
                                </span>
                              </span>
                              <span className="text-muted-foreground">Due</span>
                              <span>{r.due_date}</span>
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
                        </TooltipContent>
                      </Tooltip>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Quick add sub-task from Timeline WBS */}
      {addingChildFor && user && (
        <TaskFormDialog
          open={!!addingChildFor}
          onOpenChange={(o) => !o && setAddingChildFor(null)}
          mode="create"
          projectId={projectId}
          userId={user.id}
          parentTaskId={addingChildFor.id}
          defaults={{
            start_date: addingChildFor.start_date ?? "",
            end_date: addingChildFor.end_date ?? "",
          }}
        />
      )}
    </TooltipProvider>
  );
}


