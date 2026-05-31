import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { StatusBadge, type ProjectStatus } from "@/lib/status";
import { DataTable } from "@/components/data-table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type ProjectRow = {
  id: string;
  code: string;
  name: string;
  customer: string | null;
  status: ProjectStatus;
  contract_value: number | null;
  manager_id: string | null;
  manager_name?: string | null;
  manager_avatar?: string | null;
};



export const Route = createFileRoute("/_app/projects/")({
  head: () => ({ meta: [{ title: "Projects — Atelier PM" }] }),
  component: ProjectsPage,
});

function ProjectsPage() {
  const { roles, user } = useAuth();
  const canCreate = roles.includes("admin") || roles.includes("head_pm");
  const [open, setOpen] = useState(false);

  const { data: projects, isLoading } = useQuery({
    queryKey: ["projects"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("projects")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      const rows = (data ?? []) as any[];
      const ids = Array.from(new Set(rows.map((r) => r.manager_id).filter(Boolean))) as string[];
      let profilesById: Record<string, { full_name: string | null; email: string | null; avatar_url: string | null }> = {};
      if (ids.length > 0) {
        const { data: profs } = await supabase
          .from("profiles")
          .select("id, full_name, email, avatar_url")
          .in("id", ids);
        for (const p of profs ?? []) {
          profilesById[(p as any).id] = {
            full_name: (p as any).full_name,
            email: (p as any).email,
            avatar_url: (p as any).avatar_url,
          };
        }
      }
      return rows.map((r) => {
        const prof = r.manager_id ? profilesById[r.manager_id] : null;
        return {
          ...r,
          manager_name: prof?.full_name || prof?.email || null,
          manager_avatar: prof?.avatar_url || null,
        };
      });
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
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="size-3.5" /> New project
          </Button>
        ) : (
          <div className="text-xs text-muted-foreground">
            Read-only · ask an admin to add projects
          </div>
        )}
      </header>

      <div className="mt-8">
        <DataTable
          columns={projectColumns}
          data={(projects ?? []) as ProjectRow[]}
          isLoading={isLoading}
          emptyMessage="No projects yet."
          pageSize={10}
        />
      </div>

      {user && (
        <NewProjectDialog
          open={open}
          onOpenChange={setOpen}
          userId={user.id}
        />
      )}
    </div>
  );
}

const projectColumns: ColumnDef<ProjectRow>[] = [
  {
    accessorKey: "code",
    header: "Code",
    cell: ({ row }) => (
      <span className="font-mono text-xs text-muted-foreground">{row.original.code}</span>
    ),
  },
  {
    accessorKey: "name",
    header: "Name",
    cell: ({ row }) => (
      <Link
        to="/projects/$id"
        params={{ id: row.original.id }}
        className="font-medium hover:underline"
      >
        {row.original.name}
      </Link>
    ),
  },
  {
    accessorKey: "customer",
    header: "Customer",
    cell: ({ row }) => (
      <span className="text-muted-foreground">{row.original.customer ?? "—"}</span>
    ),
  },
  {
    id: "manager",
    header: "Manager",
    cell: ({ row }) => {
      const r = row.original;
      if (!r.manager_id) {
        return (
          <span className="inline-flex items-center rounded-full bg-destructive/15 text-destructive px-2 py-0.5 text-[10px] font-medium">
            ⚠️ Unassigned
          </span>
        );
      }
      const name = r.manager_name || "Assigned";
      const initials = name.split(/\s+/).map((s) => s[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
      return (
        <div className="flex items-center gap-2">
          <div className="size-6 rounded-full bg-muted text-[10px] font-medium flex items-center justify-center overflow-hidden">
            {r.manager_avatar ? (
              <img src={r.manager_avatar} alt={name} className="size-full object-cover" />
            ) : (
              <span>{initials}</span>
            )}
          </div>
          <span className="text-xs">{name}</span>
        </div>
      );
    },
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
  {
    accessorKey: "contract_value",
    header: () => <div className="text-right">Contract</div>,
    cell: ({ row }) => (
      <div className="text-right tabular-nums">
        {row.original.contract_value
          ? `$${Number(row.original.contract_value).toLocaleString()}`
          : "—"}
      </div>
    ),
    sortingFn: (a, b) =>
      Number(a.original.contract_value ?? 0) - Number(b.original.contract_value ?? 0),
  },
];


const projectSchema = z
  .object({
    name: z.string().trim().min(1, "Project name is required").max(120),
    customer: z.string().trim().max(120).optional().or(z.literal("")),
    contract_value: z
      .string()
      .optional()
      .refine((v) => !v || (!Number.isNaN(Number(v)) && Number(v) >= 0), {
        message: "Must be a positive number",
      }),
    start_date: z.string().optional().or(z.literal("")),
    end_date: z.string().optional().or(z.literal("")),
  })
  .refine(
    (v) => !v.start_date || !v.end_date || v.start_date <= v.end_date,
    { message: "End date must be after start date", path: ["end_date"] },
  );

type ProjectForm = z.infer<typeof projectSchema>;

function NewProjectDialog({
  open,
  onOpenChange,
  userId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
}) {
  const qc = useQueryClient();
  const form = useForm<ProjectForm>({
    resolver: zodResolver(projectSchema),
    defaultValues: {
      name: "",
      customer: "",
      contract_value: "",
      start_date: "",
      end_date: "",
    },
  });

  const create = useMutation({
    mutationFn: async (v: ProjectForm) => {
      const { error } = await supabase.from("projects").insert({
        name: v.name,
        customer: v.customer || null,
        contract_value: v.contract_value ? Number(v.contract_value) : 0,
        start_date: v.start_date || null,
        end_date: v.end_date || null,
        created_by: userId,
        pm_owner: userId,
        code: "",
      } as any);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      toast.success("Project created");
      form.reset();
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to create project"),
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) form.reset();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">New project</DialogTitle>
          <DialogDescription>
            Add a project to your portfolio. You can refine details later.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit((v) => create.mutate(v))}
            className="space-y-4"
          >
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Project name</FormLabel>
                  <FormControl>
                    <Input placeholder="Acme rebrand" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="customer"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Customer</FormLabel>
                  <FormControl>
                    <Input placeholder="Optional" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="start_date"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Start date</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="end_date"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>End date</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="contract_value"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Contract value (USD)</FormLabel>
                  <FormControl>
                    <Input type="number" min={0} placeholder="0" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Creating…" : "Create project"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
