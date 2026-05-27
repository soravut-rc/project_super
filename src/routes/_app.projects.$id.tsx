import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Plus, X } from "lucide-react";

export const Route = createFileRoute("/_app/projects/$id")({
  head: () => ({ meta: [{ title: "Project — Atelier PM" }] }),
  component: ProjectDetail,
});

const COLUMNS: { key: "not_started" | "in_progress" | "blocked" | "completed" | "delayed"; label: string; tone: string }[] = [
  { key: "not_started", label: "Not started", tone: "bg-muted text-muted-foreground" },
  { key: "in_progress", label: "In progress", tone: "bg-info/15 text-info" },
  { key: "blocked", label: "Blocked", tone: "bg-destructive/15 text-destructive" },
  { key: "delayed", label: "Delayed", tone: "bg-warning/15 text-warning" },
  { key: "completed", label: "Completed", tone: "bg-success/15 text-success" },
];

function ProjectDetail() {
  const { id } = Route.useParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);

  const { data: project } = useQuery({
    queryKey: ["project", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("projects").select("*").eq("id", id).single();
      if (error) throw error;
      return data;
    },
  });

  const { data: tasks } = useQuery({
    queryKey: ["tasks", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("tasks").select("*").eq("project_id", id).order("created_at");
      if (error) throw error;
      return data;
    },
  });

  const move = useMutation({
    mutationFn: async ({ taskId, status }: { taskId: string; status: typeof COLUMNS[number]["key"] }) => {
      const { error } = await supabase.from("tasks").update({ status }).eq("id", taskId);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tasks", id] }),
  });

  return (
    <div className="max-w-7xl mx-auto px-6 py-10">
      <Link to="/projects" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3" /> All projects
      </Link>
      <header className="mt-3 flex items-end justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="font-mono">{project?.code}</span>
            {project?.customer && <span>· {project.customer}</span>}
          </div>
          <h1 className="font-serif text-3xl mt-1">{project?.name ?? "—"}</h1>
        </div>
        <button
          onClick={() => setAdding(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:opacity-90"
        >
          <Plus className="size-3.5" /> Add task
        </button>
      </header>

      <div className="mt-8 grid grid-cols-2 md:grid-cols-5 gap-3">
        {COLUMNS.map((col) => {
          const colTasks = tasks?.filter(t => t.status === col.key) ?? [];
          return (
            <div
              key={col.key}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const taskId = e.dataTransfer.getData("text/plain");
                if (taskId) move.mutate({ taskId, status: col.key });
              }}
              className="rounded-xl border bg-surface-muted/40 min-h-[400px] flex flex-col"
            >
              <div className="flex items-center justify-between px-3 py-2.5 border-b">
                <div className="flex items-center gap-2">
                  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${col.tone}`}>{col.label}</span>
                </div>
                <span className="text-xs text-muted-foreground tabular-nums">{colTasks.length}</span>
              </div>
              <div className="p-2 space-y-2 flex-1">
                <AnimatePresence>
                  {colTasks.map((t) => (
                    <motion.div
                      key={t.id}
                      layout
                      initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                      draggable
                      onDragStart={(e: any) => e.dataTransfer.setData("text/plain", t.id)}
                      className="rounded-lg border bg-card p-3 cursor-grab active:cursor-grabbing hover:shadow-sm"
                    >
                      <div className="text-sm font-medium leading-snug">{t.title}</div>
                      {t.description && <div className="mt-1 text-xs text-muted-foreground line-clamp-2">{t.description}</div>}
                      <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
                        <PriorityPill priority={t.priority} />
                        {t.end_date && <span>{new Date(t.end_date).toLocaleDateString()}</span>}
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            </div>
          );
        })}
      </div>

      <AnimatePresence>
        {adding && (
          <AddTaskDialog
            projectId={id}
            userId={user!.id}
            onClose={() => setAdding(false)}
            onCreated={() => { qc.invalidateQueries({ queryKey: ["tasks", id] }); setAdding(false); }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function PriorityPill({ priority }: { priority: string }) {
  const map: Record<string, string> = {
    low: "text-muted-foreground",
    medium: "text-info",
    high: "text-warning",
    critical: "text-destructive",
  };
  return <span className={`capitalize ${map[priority]}`}>{priority}</span>;
}

function AddTaskDialog({ projectId, userId, onClose, onCreated }: { projectId: string; userId: string; onClose: () => void; onCreated: () => void }) {
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [priority, setPriority] = useState<"low" | "medium" | "high" | "critical">("medium");
  const [end, setEnd] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("tasks").insert({
        project_id: projectId, title, description: desc || null,
        priority, end_date: end || null, assignee: userId, created_by: userId,
      } as any);
      if (error) throw error;
    },
    onSuccess: onCreated,
    onError: (e: any) => setErr(e.message),
  });

  return (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-foreground/30 backdrop-blur-sm grid place-items-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }}
        className="w-full max-w-md rounded-xl border bg-card p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-xl">New task</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="size-4" /></button>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); setErr(null); create.mutate(); }} className="mt-5 space-y-3">
          <input value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="Task title"
            className="w-full rounded-md border bg-surface px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring/40" />
          <textarea value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Description (optional)" rows={3}
            className="w-full rounded-md border bg-surface px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring/40" />
          <div className="grid grid-cols-2 gap-2">
            <select value={priority} onChange={(e) => setPriority(e.target.value as any)}
              className="rounded-md border bg-surface px-3 py-2 text-sm">
              {["low", "medium", "high", "critical"].map(p => <option key={p} value={p}>{p}</option>)}
            </select>
            <input type="date" value={end} onChange={(e) => setEnd(e.target.value)}
              className="rounded-md border bg-surface px-3 py-2 text-sm" />
          </div>
          {err && <div className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{err}</div>}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="rounded-md border px-3 py-1.5 text-sm hover:bg-accent">Cancel</button>
            <button type="submit" disabled={create.isPending} className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:opacity-90 disabled:opacity-50">
              {create.isPending ? "Adding…" : "Add task"}
            </button>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
}
