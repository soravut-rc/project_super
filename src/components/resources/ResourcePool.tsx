import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil, Plus, Trash2, Users, Clock } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";

export const RESOURCE_ROLES = [
  "Project Manager",
  "Lead Engineer",
  "Engineer",
  "Worker",
] as const;
export type ResourceRole = (typeof RESOURCE_ROLES)[number];

export type ProjectResource = {
  id: string;
  project_id: string;
  name: string;
  role: ResourceRole | null;
  rate_per_day: number;
};

const currency = (n: number) =>
  n.toLocaleString(undefined, { style: "currency", currency: "USD" });

export function ResourcePool({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const key = ["project-resources", projectId] as const;

  const { data: resources = [], isLoading } = useQuery<ProjectResource[]>({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("project_resources")
        .select("id, project_id, name, role, rate_per_day")
        .eq("project_id", projectId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as ProjectResource[];
    },
  });

  const { data: totalMandays = 0 } = useQuery<number>({
    queryKey: ["project-mandays", projectId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("task_resources")
        .select("allocated_mandays, tasks!inner(project_id)")
        .eq("tasks.project_id", projectId);
      if (error) throw error;
      return (data ?? []).reduce(
        (s: number, r: any) => s + (Number(r.allocated_mandays) || 0),
        0,
      );
    },
  });

  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectResource | null>(null);
  const [deleting, setDeleting] = useState<ProjectResource | null>(null);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ["project-mandays", projectId] });
    qc.invalidateQueries({ queryKey: ["project-labor-total", projectId] });
  };

  const saveMut = useMutation({
    mutationFn: async (v: {
      id?: string;
      name: string;
      role: ResourceRole;
      rate_per_day: number;
    }) => {
      if (v.id) {
        const { error } = await supabase
          .from("project_resources")
          .update({ name: v.name, role: v.role, rate_per_day: v.rate_per_day })
          .eq("id", v.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("project_resources").insert({
          project_id: projectId,
          name: v.name,
          role: v.role,
          rate_per_day: v.rate_per_day,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Saved");
      invalidate();
      setAddOpen(false);
      setEditing(null);
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to save"),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("project_resources")
        .delete()
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Removed");
      invalidate();
      setDeleting(null);
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to remove"),
  });

  const totalMembers = resources.length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <SummaryCard
          icon={<Users className="size-4" />}
          label="Total Team Members"
          value={totalMembers.toString()}
        />
        <SummaryCard
          icon={<Clock className="size-4" />}
          label="Total Project Man-days"
          value={totalMandays.toLocaleString(undefined, {
            maximumFractionDigits: 2,
          })}
        />
      </div>

      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-serif text-lg">Resource Pool</h2>
          <p className="text-xs text-muted-foreground">
            Team members available to be assigned to tasks on this project.
          </p>
        </div>
        <Button size="sm" onClick={() => setAddOpen(true)}>
          <Plus className="size-3.5" /> Add Member
        </Button>
      </div>

      <div className="rounded-xl border bg-card shadow-[var(--shadow-card)]">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Role</TableHead>
              <TableHead className="text-right">Rate / Day</TableHead>
              <TableHead className="w-[100px]" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell
                  colSpan={4}
                  className="text-center text-muted-foreground py-8"
                >
                  Loading…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && resources.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={4}
                  className="text-center text-muted-foreground py-10"
                >
                  No team members yet. Add one to start assigning to tasks.
                </TableCell>
              </TableRow>
            )}
            {resources.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">{r.name}</TableCell>
                <TableCell>
                  {r.role ? (
                    <Badge variant="secondary">{r.role}</Badge>
                  ) : (
                    <span className="text-muted-foreground text-xs">—</span>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {currency(Number(r.rate_per_day) || 0)}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-0.5">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      onClick={() => setEditing(r)}
                      title="Edit"
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                      onClick={() => setDeleting(r)}
                      title="Remove"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <ResourceFormDialog
        open={addOpen || !!editing}
        onOpenChange={(o) => {
          if (!o) {
            setAddOpen(false);
            setEditing(null);
          }
        }}
        initial={editing}
        onSubmit={(v) =>
          saveMut.mutate({ ...v, id: editing?.id })
        }
        pending={saveMut.isPending}
      />

      <AlertDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove team member?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.name} will be unassigned from all tasks on this
              project. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleting && deleteMut.mutate(deleting.id)}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function SummaryCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border bg-card shadow-[var(--shadow-card)] p-4 flex items-center gap-3">
      <div className="size-9 rounded-md bg-primary/10 text-primary flex items-center justify-center">
        {icon}
      </div>
      <div>
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="text-2xl font-serif tabular-nums">{value}</div>
      </div>
    </div>
  );
}

function ResourceFormDialog({
  open,
  onOpenChange,
  initial,
  onSubmit,
  pending,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial: ProjectResource | null;
  onSubmit: (v: { name: string; role: ResourceRole; rate_per_day: number }) => void;
  pending: boolean;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [role, setRole] = useState<ResourceRole>(
    (initial?.role as ResourceRole) ?? "Engineer",
  );
  const [rate, setRate] = useState<string>(
    initial ? String(initial.rate_per_day) : "0",
  );

  // re-sync when initial changes / dialog opens
  useMemo(() => {
    setName(initial?.name ?? "");
    setRole((initial?.role as ResourceRole) ?? "Engineer");
    setRate(initial ? String(initial.rate_per_day) : "0");
  }, [initial, open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">
            {initial ? "Edit team member" : "Add team member"}
          </DialogTitle>
          <DialogDescription>
            Resources can be assigned to tasks and contribute to labor cost.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = name.trim();
            if (!trimmed) return;
            const rateN = Number(rate);
            if (!isFinite(rateN) || rateN < 0) return;
            onSubmit({ name: trimmed, role, rate_per_day: rateN });
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Name</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full name"
              required
              maxLength={120}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Role</label>
            <Select value={role} onValueChange={(v) => setRole(v as ResourceRole)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RESOURCE_ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Rate per day (USD)</label>
            <Input
              type="number"
              min="0"
              step="0.01"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              required
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : initial ? "Save changes" : "Add member"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
