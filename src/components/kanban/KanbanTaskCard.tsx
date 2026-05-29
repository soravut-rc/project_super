import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, ListChecks } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Progress } from "@/components/ui/progress";
import { PriorityBadge } from "@/lib/status";
import { cn } from "@/lib/utils";
import type { KanbanTask } from "./types";

type Props = {
  task: KanbanTask;
  handleProps?: Record<string, any>;
  dragging?: boolean;
  onClick?: () => void;
};

/**
 * Pure visual representation of a task card.
 * Receives a task as a prop — no data fetching.
 */
export function KanbanTaskCard({ task, handleProps, dragging, onClick }: Props) {
  const initials = (task.assignee_name ?? "?").slice(0, 1).toUpperCase();
  const total = task.subtask_total ?? 0;
  const done = task.subtask_done ?? 0;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  return (
    <Card
      className={cn(
        "group transition-shadow hover:shadow-sm",
        onClick && "cursor-pointer",
        dragging && "shadow-lg ring-2 ring-ring/40 rotate-1",
      )}
      onClick={onClick}
    >
      <CardContent className="p-3">
        <div className="flex items-start gap-1.5">
          <button
            type="button"
            {...handleProps}
            onClick={(e) => e.stopPropagation()}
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

            {total > 0 && (
              <div className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
                <ListChecks className="size-3" />
                <span className="tabular-nums">
                  {done}/{total}
                </span>
                <Progress value={pct} className="h-1 flex-1" />
              </div>
            )}

            <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <PriorityBadge priority={task.priority} />
              <span className="tabular-nums font-medium text-foreground/70">
                {task.progress ?? 0}%
              </span>

              <div className="flex items-center gap-2">
                {task.end_date && (
                  <span>{new Date(task.end_date).toLocaleDateString()}</span>
                )}
                {task.assignee && (
                  <Avatar className="size-5">
                    {task.assignee_avatar_url ? (
                      <AvatarImage src={task.assignee_avatar_url} alt="" />
                    ) : null}
                    <AvatarFallback className="text-[10px]">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                )}
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Sortable wrapper — bound to dnd-kit's useSortable.
 * Use this inside a SortableContext (i.e. inside KanbanColumn).
 */
export function SortableKanbanTaskCard({
  task,
  onClick,
}: {
  task: KanbanTask;
  onClick?: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: task.id, data: { type: "task", status: task.status } });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div ref={setNodeRef} style={style} className={cn(isDragging && "opacity-30")}>
      <KanbanTaskCard
        task={task}
        handleProps={{ ...attributes, ...listeners }}
        onClick={onClick}
      />
    </div>
  );
}
