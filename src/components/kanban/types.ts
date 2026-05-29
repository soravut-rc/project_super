import type { TaskStatus, Priority } from "@/lib/status";

export type KanbanTask = {
  id: string;
  project_id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: Priority;
  end_date: string | null;
  position: number;
  created_at: string;
  assignee?: string | null;
  assignee_name?: string | null;
  assignee_avatar_url?: string | null;
};

export type TaskMove = {
  taskId: string;
  status: TaskStatus;
  position: number;
};
