import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type Subtask = {
  id: string;
  task_id: string;
  title: string;
  is_completed: boolean;
  position: number;
  created_at: string;
};

const addSchema = z.object({
  title: z.string().trim().min(1, "Required").max(200),
});
type AddForm = z.infer<typeof addSchema>;

export function SubtaskChecklist({ taskId }: { taskId: string }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const key = ["subtasks", taskId] as const;

  const { data: subtasks = [], isLoading } = useQuery<Subtask[]>({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("subtasks")
        .select("id, task_id, title, is_completed, position, created_at")
        .eq("task_id", taskId)
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Subtask[];
    },
  });

  const form = useForm<AddForm>({
    resolver: zodResolver(addSchema),
    defaultValues: { title: "" },
  });

  const add = useMutation({
    mutationFn: async (v: AddForm) => {
      const nextPos =
        (subtasks[subtasks.length - 1]?.position ?? 0) + 1000;
      const { error } = await supabase.from("subtasks").insert({
        task_id: taskId,
        title: v.title,
        position: nextPos,
        created_by: user?.id ?? null,
      } as any);
      if (error) throw error;
    },
    onSuccess: () => {
      form.reset();
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ["subtask-counts"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not add subtask"),
  });

  const toggle = useMutation({
    mutationFn: async (v: { id: string; is_completed: boolean }) => {
      const { error } = await supabase
        .from("subtasks")
        .update({ is_completed: v.is_completed })
        .eq("id", v.id);
      if (error) throw error;
    },
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<Subtask[]>(key);
      qc.setQueryData<Subtask[]>(key, (prev) =>
        (prev ?? []).map((s) =>
          s.id === v.id ? { ...s, is_completed: v.is_completed } : s,
        ),
      );
      return { previous };
    },
    onError: (e: any, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
      toast.error(e?.message ?? "Could not update subtask");
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["subtask-counts"] });
    },
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("subtasks").delete().eq("id", id);
      if (error) throw error;
    },
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<Subtask[]>(key);
      qc.setQueryData<Subtask[]>(key, (prev) =>
        (prev ?? []).filter((s) => s.id !== id),
      );
      return { previous };
    },
    onError: (e: any, _id, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
      toast.error(e?.message ?? "Could not delete subtask");
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["subtask-counts"] });
    },
  });

  const done = subtasks.filter((s) => s.is_completed).length;
  const total = subtasks.length;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium">Sub-tasks</h3>
        <span className="text-xs text-muted-foreground tabular-nums">
          {done}/{total}
        </span>
      </div>

      <div className="space-y-1">
        {isLoading && (
          <div className="text-xs text-muted-foreground">Loading…</div>
        )}
        {!isLoading && subtasks.length === 0 && (
          <div className="text-xs text-muted-foreground italic">
            No sub-tasks yet.
          </div>
        )}
        {subtasks.map((s) => (
          <div
            key={s.id}
            className="group flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-muted/50"
          >
            <Checkbox
              checked={s.is_completed}
              onCheckedChange={(c) =>
                toggle.mutate({ id: s.id, is_completed: c === true })
              }
            />
            <span
              className={cn(
                "flex-1 text-sm",
                s.is_completed && "line-through text-muted-foreground",
              )}
            >
              {s.title}
            </span>
            <button
              type="button"
              onClick={() => remove.mutate(s.id)}
              className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-opacity"
              aria-label="Delete subtask"
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        ))}
      </div>

      <form
        onSubmit={form.handleSubmit((v) => add.mutate(v))}
        className="flex items-start gap-2 pt-1"
      >
        <div className="flex-1">
          <Input
            placeholder="Add a sub-task…"
            {...form.register("title")}
            disabled={add.isPending}
          />
          {form.formState.errors.title && (
            <p className="mt-1 text-xs text-destructive">
              {form.formState.errors.title.message}
            </p>
          )}
        </div>
        <Button type="submit" size="sm" disabled={add.isPending}>
          {add.isPending ? "Adding…" : "Add"}
        </Button>
      </form>
    </div>
  );
}
