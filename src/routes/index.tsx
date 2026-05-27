import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { motion } from "framer-motion";
import { ArrowRight, Sparkles, Layers, GitBranch, BarChart3 } from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Atelier PM — Modern project management" },
      { name: "description", content: "From presale opportunity to project closure. One workspace." },
    ],
  }),
  component: Landing,
});

function Landing() {
  const { user, loading } = useAuth();
  if (!loading && user) return <Navigate to="/dashboard" />;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto max-w-6xl flex items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2">
          <div className="size-7 rounded-md bg-primary/10 text-primary grid place-items-center">
            <Sparkles className="size-4" />
          </div>
          <span className="font-serif text-lg">Atelier PM</span>
        </div>
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90"
        >
          Sign in <ArrowRight className="size-3.5" />
        </Link>
      </header>

      <main className="mx-auto max-w-3xl px-6 pt-20 pb-24 text-center">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: "easeOut" }}
        >
          <div className="inline-flex items-center gap-1.5 rounded-full border bg-surface px-3 py-1 text-xs text-muted-foreground">
            Enterprise project management
          </div>
          <h1 className="mt-6 font-serif text-5xl md:text-6xl leading-[1.05] text-foreground">
            A quieter way to run<br />complex projects.
          </h1>
          <p className="mt-5 text-base text-muted-foreground max-w-xl mx-auto">
            From presale opportunity to closure — opportunities, kick-offs, cost sheets,
            risks, and dashboards. Calm, fast, and built for teams.
          </p>
          <div className="mt-8 flex items-center justify-center gap-3">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
            >
              Get started <ArrowRight className="size-3.5" />
            </Link>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.2 }}
          className="mt-20 grid sm:grid-cols-3 gap-3 text-left"
        >
          {[
            { icon: Layers, title: "Projects", body: "Auto-generated codes, owners, contracts." },
            { icon: GitBranch, title: "Tasks", body: "Kanban with status, priority, progress." },
            { icon: BarChart3, title: "Insights", body: "Portfolio at a glance — what's at risk." },
          ].map((f) => (
            <div key={f.title} className="rounded-xl border bg-surface p-5">
              <f.icon className="size-4 text-primary" />
              <div className="mt-3 text-sm font-medium">{f.title}</div>
              <div className="mt-1 text-xs text-muted-foreground">{f.body}</div>
            </div>
          ))}
        </motion.div>
      </main>
    </div>
  );
}
