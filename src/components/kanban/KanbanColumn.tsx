import { useDroppable } from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";

import { TaskStatusBadge, TASK_STATUS, type TaskStatus } from "@/lib/status";
import { cn } from "@/lib/utils";
import { SortableKanbanTaskCard } from "./KanbanTaskCard";
import type { KanbanTask } from "./types";

type Props = {
  status: TaskStatus;
  tasks: KanbanTask[];
  onTaskClick?: (task: KanbanTask) => void;
};

/**
 * Droppable column hosting a vertical sortable list of task cards.
 * Receives its tasks as a prop — no data fetching.
 */
export function KanbanColumn({ status, tasks, onTaskClick }: Props) {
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
        <span className="text-xs text-muted-foreground tabular-nums">
          {tasks.length}
        </span>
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
            <SortableKanbanTaskCard
              key={t.id}
              task={t}
              onClick={onTaskClick ? () => onTaskClick(t) : undefined}
            />
          ))}
        </div>
      </SortableContext>
    </div>
  );
}
