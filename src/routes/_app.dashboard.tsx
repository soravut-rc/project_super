import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { motion } from "framer-motion";
import { FolderKanban, ListChecks, CheckCircle2, AlertCircle } from "lucide-react";

export const Route = createFileRoute("/_app/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — Atelier PM" }] }),
  component: Dashboard,
});

function Dashboard() {
  const { user } = useAuth();

  const { data: projects } = useQuery({
    queryKey: ["dashboard-projects"],
    queryFn: async () => {
      const { data, error } = await supabase.from("projects").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const { data: tasks } = useQuery({
    queryKey: ["dashboard-tasks", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tasks").select("*, projects(name, code)")
        .eq("assignee", user!.id).order("end_date", { ascending: true }).limit(8);
      if (error) throw error;
      return data;
    },
    enabled: !!user,
  });

  const stats = [
    { label: "Active projects", value: projects?.filter(p => p.status === "active").length ?? 0, icon: FolderKanban, tone: "info" },
    { label: "Total projects", value: projects?.length ?? 0, icon: FolderKanban, tone: "default" },
    { label: "My open tasks", value: tasks?.filter(t => t.status !== "completed").length ?? 0, icon: ListChecks, tone: "warning" },
    { label: "Completed", value: tasks?.filter(t => t.status === "completed").length ?? 0, icon: CheckCircle2, tone: "success" },
  ];

  return (
    <div className="max-w-6xl mx-auto px-6 py-10">
      <header className="flex items-end justify-between">
        <div>
          <p className="text-xs text-muted-foreground">Workspace</p>
          <h1 className="font-serif text-3xl mt-1">Good to see you back</h1>
        </div>
        <Link
          to="/projects"
          className="text-xs text-muted-foreground hover:text-foreground"
        >
          View all projects →
        </Link>
      </header>

      <motion.div
        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}
        className="mt-8 grid grid-cols-2 lg:grid-cols-4 gap-3"
      >
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border bg-surface p-4">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs">{s.label}</span>
              <s.icon className="size-3.5" />
            </div>
            <div className="mt-2 font-serif text-3xl text-foreground">{s.value}</div>
          </div>
        ))}
      </motion.div>

      <section className="mt-10 grid lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3 rounded-xl border bg-surface">
          <div className="px-5 py-3 border-b flex items-center justify-between">
            <h2 className="text-sm font-medium">Recent projects</h2>
            <Link to="/projects" className="text-xs text-muted-foreground hover:text-foreground">All</Link>
          </div>
          <div className="divide-y">
            {(projects ?? []).slice(0, 6).map((p) => (
              <Link
                key={p.id} to="/projects/$id" params={{ id: p.id }}
                className="flex items-center justify-between px-5 py-3 hover:bg-accent/40"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{p.name}</div>
                  <div className="text-xs text-muted-foreground">{p.code} · {p.customer ?? "—"}</div>
                </div>
                <StatusPill status={p.status} />
              </Link>
            ))}
            {!projects?.length && (
              <div className="px-5 py-10 text-center text-sm text-muted-foreground">
                No projects yet — <Link to="/projects" className="text-primary">create your first</Link>.
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-2 rounded-xl border bg-surface">
          <div className="px-5 py-3 border-b">
            <h2 className="text-sm font-medium">My upcoming tasks</h2>
          </div>
          <div className="divide-y">
            {(tasks ?? []).map((t: any) => (
              <div key={t.id} className="px-5 py-3">
                <div className="text-sm font-medium truncate">{t.title}</div>
                <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                  <span>{t.projects?.code}</span>
                  {t.end_date && <><span>·</span><span>Due {new Date(t.end_date).toLocaleDateString()}</span></>}
                </div>
              </div>
            ))}
            {!tasks?.length && (
              <div className="px-5 py-10 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
                <AlertCircle className="size-4" />
                No tasks assigned to you yet.
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, string> = {
    planning: "bg-muted text-muted-foreground",
    active: "bg-info/15 text-info",
    on_hold: "bg-warning/15 text-warning",
    completed: "bg-success/15 text-success",
    cancelled: "bg-destructive/15 text-destructive",
  };
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${map[status] ?? ""}`}>
      {status.replace("_", " ")}
    </span>
  );
}
