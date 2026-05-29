import { useMemo, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  closestCorners,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";

import type { TaskStatus } from "@/lib/status";
import { KanbanColumn } from "./KanbanColumn";
import { KanbanTaskCard } from "./KanbanTaskCard";
import type { KanbanTask, TaskMove } from "./types";

const DEFAULT_COLUMNS: TaskStatus[] = [
  "not_started",
  "in_progress",
  "blocked",
  "delayed",
  "completed",
];

const POSITION_STEP = 1000;

type Props = {
  tasks: KanbanTask[];
  columns?: TaskStatus[];
  /**
   * Fired when a card has been dropped in a new position.
   * Parent owns the persistence and optimistic cache update.
   */
  onTaskMove?: (move: TaskMove) => void;
  onTaskClick?: (task: KanbanTask) => void;
};

/**
 * Main container. Manages DndContext, sensors, drag overlay,
 * and groups incoming tasks into columns.
 *
 * Pure UI: data comes in via props, persistence goes out via onTaskMove.
 */
export function KanbanBoard({
  tasks,
  columns = DEFAULT_COLUMNS,
  onTaskMove,
  onTaskClick,
}: Props) {
  const [activeId, setActiveId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const byColumn = useMemo(() => {
    const map = Object.fromEntries(
      columns.map((c) => [c, [] as KanbanTask[]]),
    ) as Record<TaskStatus, KanbanTask[]>;
    for (const t of tasks) {
      if (map[t.status]) map[t.status].push(t);
    }
    for (const k of columns) {
      map[k].sort(
        (a, b) =>
          a.position - b.position ||
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
      );
    }
    return map;
  }, [tasks, columns]);

  const activeTask = activeId
    ? tasks.find((t) => t.id === activeId) ?? null
    : null;

  function findColumn(id: string): TaskStatus | null {
    if ((columns as string[]).includes(id)) return id as TaskStatus;
    const t = tasks.find((x) => x.id === id);
    return t ? t.status : null;
  }

  function handleDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveId(null);
    if (!onTaskMove) return;
    const { active, over } = event;
    if (!over) return;

    const activeIdStr = String(active.id);
    const overIdStr = String(over.id);
    if (activeIdStr === overIdStr) return;

    const fromCol = findColumn(activeIdStr);
    const toCol = findColumn(overIdStr);
    if (!fromCol || !toCol) return;

    const destListWithout = byColumn[toCol].filter(
      (t) => t.id !== activeIdStr,
    );

    let insertIndex: number;
    if ((columns as string[]).includes(overIdStr)) {
      insertIndex = destListWithout.length;
    } else {
      const overIndex = destListWithout.findIndex((t) => t.id === overIdStr);
      insertIndex = overIndex < 0 ? destListWithout.length : overIndex;
    }

    const prev = destListWithout[insertIndex - 1];
    const next = destListWithout[insertIndex];
    let newPosition: number;
    if (!prev && !next) newPosition = POSITION_STEP;
    else if (!prev) newPosition = next!.position - POSITION_STEP;
    else if (!next) newPosition = prev.position + POSITION_STEP;
    else newPosition = (prev.position + next.position) / 2;

    onTaskMove({ taskId: activeIdStr, status: toCol, position: newPosition });
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <div
        className="grid gap-3"
        style={{
          gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))`,
        }}
      >
        {columns.map((col) => (
          <KanbanColumn
            key={col}
            status={col}
            tasks={byColumn[col]}
            onTaskClick={onTaskClick}
          />
        ))}
      </div>
      <DragOverlay>
        {activeTask ? <KanbanTaskCard task={activeTask} dragging /> : null}
      </DragOverlay>
    </DndContext>
  );
}
