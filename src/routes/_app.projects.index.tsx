import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Plus, X } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

export const Route = createFileRoute("/_app/projects/")({
  head: () => ({ meta: [{ title: "Projects — Atelier PM" }] }),
  component: ProjectsPage,
});

function ProjectsPage() {
  const { roles, user } = useAuth();
  const canCreate = roles.includes("admin") || roles.includes("head_pm");
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data: projects, isLoading } = useQuery({
    queryKey: ["projects"],
    queryFn: async () => {
      const { data, error } = await supabase.from("projects").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  return (
    <div className="max-w-6xl mx-auto px-6 py-10">
      <header className="flex items-end justify-between">
        <div>
          <p className="text-xs text-muted-foreground">Portfolio</p>
          <h1 className="font-serif text-3xl mt-1">Projects</h1>
        </div>
        {canCreate ? (
          <button
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:opacity-90"
          >
            <Plus className="size-3.5" /> New project
          </button>
        ) : (
          <div className="text-xs text-muted-foreground">Read-only · ask an admin to add projects</div>
        )}
      </header>

      <div className="mt-8 rounded-xl border bg-surface overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-surface-muted/60 text-muted-foreground">
            <tr className="text-left">
              <th className="px-4 py-2.5 font-medium">Code</th>
              <th className="px-4 py-2.5 font-medium">Name</th>
              <th className="px-4 py-2.5 font-medium">Customer</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5 font-medium text-right">Contract</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading && (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">Loading…</td></tr>
            )}
            {!isLoading && !projects?.length && (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">No projects yet.</td></tr>
            )}
            {projects?.map((p) => (
              <tr key={p.id} className="hover:bg-accent/40">
                <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{p.code}</td>
                <td className="px-4 py-3">
                  <Link to="/projects/$id" params={{ id: p.id }} className="font-medium hover:underline">
                    {p.name}
                  </Link>
                </td>
                <td className="px-4 py-3 text-muted-foreground">{p.customer ?? "—"}</td>
                <td className="px-4 py-3"><StatusPill status={p.status} /></td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {p.contract_value ? `$${Number(p.contract_value).toLocaleString()}` : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <AnimatePresence>
        {open && <NewProjectDialog onClose={() => setOpen(false)} onCreated={() => { qc.invalidateQueries({ queryKey: ["projects"] }); setOpen(false); }} userId={user!.id} />}
      </AnimatePresence>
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

function NewProjectDialog({ onClose, onCreated, userId }: { onClose: () => void; onCreated: () => void; userId: string }) {
  const [name, setName] = useState("");
  const [customer, setCustomer] = useState("");
  const [contract, setContract] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("projects").insert({
        name, customer: customer || null,
        contract_value: contract ? Number(contract) : 0,
        start_date: start || null, end_date: end || null,
        created_by: userId, pm_owner: userId,
        code: "", // trigger fills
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
          <h2 className="font-serif text-xl">New project</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="size-4" /></button>
        </div>
        <form
          onSubmit={(e) => { e.preventDefault(); setErr(null); create.mutate(); }}
          className="mt-5 space-y-3"
        >
          <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Project name" className="w-full rounded-md border bg-surface px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring/40" />
          <input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Customer" className="w-full rounded-md border bg-surface px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring/40" />
          <div className="grid grid-cols-2 gap-2">
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="rounded-md border bg-surface px-3 py-2 text-sm" />
            <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="rounded-md border bg-surface px-3 py-2 text-sm" />
          </div>
          <input type="number" min="0" value={contract} onChange={(e) => setContract(e.target.value)} placeholder="Contract value (USD)" className="w-full rounded-md border bg-surface px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring/40" />
          {err && <div className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{err}</div>}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="rounded-md border px-3 py-1.5 text-sm hover:bg-accent">Cancel</button>
            <button type="submit" disabled={create.isPending} className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:opacity-90 disabled:opacity-50">
              {create.isPending ? "Creating…" : "Create project"}
            </button>
          </div>
        </form>
        <style>{`.input{width:100%;border-radius:0.375rem;border:1px solid var(--border);background:var(--surface);padding:0.5rem 0.75rem;font-size:0.875rem;outline:none}.input:focus{box-shadow:0 0 0 2px color-mix(in oklab, var(--ring) 40%, transparent)}`}</style>
      </motion.div>
    </motion.div>
  );
}
