import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import {
  TaskStatusBadge,
  PriorityBadge,
  type TaskStatus,
  type Priority,
} from "@/lib/status";


export const Route = createFileRoute("/_app/tasks")({
  head: () => ({ meta: [{ title: "My Tasks — Atelier PM" }] }),
  component: MyTasks,
});

function MyTasks() {
  const { user } = useAuth();
  const { data: tasks, isLoading } = useQuery({
    queryKey: ["my-tasks", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tasks").select("*, projects(name, code)")
        .eq("assignee", user!.id).order("end_date", { ascending: true });
      if (error) throw error;
      return data;
    },
    enabled: !!user,
  });

  return (
    <div className="max-w-5xl mx-auto px-6 py-10">
      <p className="text-xs text-muted-foreground">Assigned to you</p>
      <h1 className="font-serif text-3xl mt-1">My tasks</h1>

      <div className="mt-8 rounded-xl border bg-surface overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-surface-muted/60 text-muted-foreground">
            <tr className="text-left">
              <th className="px-4 py-2.5 font-medium">Task</th>
              <th className="px-4 py-2.5 font-medium">Project</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5 font-medium">Priority</th>
              <th className="px-4 py-2.5 font-medium">Due</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading && <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">Loading…</td></tr>}
            {!isLoading && !tasks?.length && (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">No tasks assigned yet.</td></tr>
            )}
            {tasks?.map((t: any) => (
              <tr key={t.id} className="hover:bg-accent/40">
                <td className="px-4 py-3 font-medium">{t.title}</td>
                <td className="px-4 py-3 text-muted-foreground">
                  <Link to="/projects/$id" params={{ id: t.project_id }} className="hover:underline">
                    {t.projects?.code} · {t.projects?.name}
                  </Link>
                </td>
                <td className="px-4 py-3"><TaskStatusBadge status={t.status as TaskStatus} /></td>
                <td className="px-4 py-3"><PriorityBadge priority={t.priority as Priority} /></td>

                <td className="px-4 py-3 text-xs text-muted-foreground">
                  {t.end_date ? new Date(t.end_date).toLocaleDateString() : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
