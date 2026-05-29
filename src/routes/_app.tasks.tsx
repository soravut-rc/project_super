import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import {
  TaskStatusBadge,
  PriorityBadge,
  type TaskStatus,
  type Priority,
} from "@/lib/status";
import { DataTable } from "@/components/data-table";

export const Route = createFileRoute("/_app/tasks")({
  head: () => ({ meta: [{ title: "My Tasks — Atelier PM" }] }),
  component: MyTasks,
});

type TaskRow = {
  id: string;
  project_id: string;
  title: string;
  status: TaskStatus;
  priority: Priority;
  end_date: string | null;
  projects: { name: string; code: string } | null;
};

function MyTasks() {
  const { user } = useAuth();
  const { data: tasks, isLoading } = useQuery({
    queryKey: ["my-tasks", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tasks")
        .select("id, project_id, title, status, priority, end_date, projects(name, code)")
        .eq("assignee", user!.id)
        .order("end_date", { ascending: true });
      if (error) throw error;
      return data as unknown as TaskRow[];
    },
    enabled: !!user,
  });

  return (
    <div className="max-w-5xl mx-auto px-6 py-10">
      <p className="text-xs text-muted-foreground">Assigned to you</p>
      <h1 className="font-serif text-3xl mt-1">My tasks</h1>

      <div className="mt-8">
        <DataTable
          columns={taskColumns}
          data={tasks ?? []}
          isLoading={isLoading}
          emptyMessage="No tasks assigned yet."
          pageSize={10}
        />
      </div>
    </div>
  );
}

const taskColumns: ColumnDef<TaskRow>[] = [
  {
    accessorKey: "title",
    header: "Task",
    cell: ({ row }) => <span className="font-medium">{row.original.title}</span>,
  },
  {
    id: "project",
    header: "Project",
    accessorFn: (r) => `${r.projects?.code ?? ""} ${r.projects?.name ?? ""}`,
    cell: ({ row }) => (
      <Link
        to="/projects/$id"
        params={{ id: row.original.project_id }}
        className="text-muted-foreground hover:underline"
      >
        {row.original.projects?.code} · {row.original.projects?.name}
      </Link>
    ),
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <TaskStatusBadge status={row.original.status} />,
  },
  {
    accessorKey: "priority",
    header: "Priority",
    cell: ({ row }) => <PriorityBadge priority={row.original.priority} />,
    sortingFn: (a, b) => {
      const order: Record<Priority, number> = { low: 0, medium: 1, high: 2, critical: 3 };
      return order[a.original.priority] - order[b.original.priority];
    },
  },
  {
    accessorKey: "end_date",
    header: "Due",
    cell: ({ row }) => (
      <span className="text-xs text-muted-foreground">
        {row.original.end_date
          ? new Date(row.original.end_date).toLocaleDateString()
          : "—"}
      </span>
    ),
    sortingFn: (a, b) => {
      const av = a.original.end_date ? new Date(a.original.end_date).getTime() : Infinity;
      const bv = b.original.end_date ? new Date(b.original.end_date).getTime() : Infinity;
      return av - bv;
    },
  },
];
