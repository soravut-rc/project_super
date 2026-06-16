import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ProjectResource } from "./ResourcePool";

type TaskResource = {
  id: string;
  allocated_mandays: number;
  total_cost: number | null;
  resource: ProjectResource | null;
};

const currency = (n: number) =>
  n.toLocaleString(undefined, { style: "currency", currency: "USD" });

export function TaskResourceSection({
  taskId,
  projectId,
}: {
  taskId: string;
  projectId: string;
}) {
  const qc = useQueryClient();
  const trKey = ["task-resources", taskId] as const;
  const prKey = ["project-resources", projectId] as const;

  const { data: resources = [] } = useQuery<ProjectResource[]>({
    queryKey: prKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("project_resources")
        .select("id, project_id, name, role, rate_per_day")
        .eq("project_id", projectId)
        .order("name", { ascending: true });
      if (error) throw error;
      return (data ?? []) as ProjectResource[];
    },
  });

  const { data: assignments = [], isLoading } = useQuery<TaskResource[]>({
    queryKey: trKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("task_resources")
        .select(
          "id, allocated_mandays, total_cost, resource:project_resources(id, project_id, name, role, rate_per_day)",
        )
        .eq("task_id", taskId);
      if (error) throw error;
      return (data ?? []) as any as TaskResource[];
    },
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: trKey });
    qc.invalidateQueries({ queryKey: ["project-mandays", projectId] });
    qc.invalidateQueries({ queryKey: ["project-labor-total", projectId] });
  };

  const assignMut = useMutation({
    mutationFn: async (v: { resourceId: string; mandays: number }) => {
      const res = resources.find((r) => r.id === v.resourceId);
      const rate = res ? Number(res.rate_per_day) || 0 : 0;
      const total = v.mandays * rate;
      const { error } = await supabase.from("task_resources").insert({
        task_id: taskId,
        resource_id: v.resourceId,
        allocated_mandays: v.mandays,
        total_cost: total,
      });
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (e: any) => toast.error(e?.message ?? "Failed to assign"),
  });

  const updateMut = useMutation({
    mutationFn: async (v: { id: string; mandays: number; rate: number }) => {
      const { error } = await supabase
        .from("task_resources")
        .update({
          allocated_mandays: v.mandays,
          total_cost: v.mandays * v.rate,
        })
        .eq("id", v.id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (e: any) => toast.error(e?.message ?? "Failed to update"),
  });

  const removeMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("task_resources")
        .delete()
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (e: any) => toast.error(e?.message ?? "Failed to remove"),
  });

  const assignedIds = useMemo(
    () => new Set(assignments.map((a) => a.resource?.id).filter(Boolean) as string[]),
    [assignments],
  );
  const available = resources.filter((r) => !assignedIds.has(r.id));

  const [pickResource, setPickResource] = useState<string>("");
  const [pickMandays, setPickMandays] = useState<string>("1");

  const totalTaskCost = assignments.reduce(
    (s, a) => s + (Number(a.total_cost) || 0),
    0,
  );

  return (
    <div className="pt-3 border-t">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-medium">Assigned Resources &amp; Man-days</h3>
        {assignments.length > 0 && (
          <span className="text-xs text-muted-foreground">
            Labor cost:{" "}
            <span className="font-medium tabular-nums text-foreground">
              {currency(totalTaskCost)}
            </span>
          </span>
        )}
      </div>

      {resources.length === 0 ? (
        <div className="text-xs text-muted-foreground italic">
          No team members yet. Add resources in the "Resources" tab first.
        </div>
      ) : (
        <div className="flex items-end gap-2">
          <div className="flex-1 min-w-0">
            <label className="text-[11px] text-muted-foreground">Resource</label>
            <Select value={pickResource} onValueChange={setPickResource}>
              <SelectTrigger>
                <SelectValue placeholder="Select a team member" />
              </SelectTrigger>
              <SelectContent>
                {available.length === 0 ? (
                  <div className="px-2 py-1.5 text-xs text-muted-foreground">
                    All resources already assigned
                  </div>
                ) : (
                  available.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name}
                      {r.role ? ` · ${r.role}` : ""} ·{" "}
                      {currency(Number(r.rate_per_day) || 0)}/d
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>
          <div className="w-28">
            <label className="text-[11px] text-muted-foreground">Man-days</label>
            <Input
              type="number"
              min="0"
              step="0.25"
              value={pickMandays}
              onChange={(e) => setPickMandays(e.target.value)}
            />
          </div>
          <Button
            type="button"
            size="sm"
            disabled={
              !pickResource ||
              !pickMandays ||
              Number(pickMandays) <= 0 ||
              assignMut.isPending
            }
            onClick={() => {
              assignMut.mutate(
                { resourceId: pickResource, mandays: Number(pickMandays) },
                {
                  onSuccess: () => {
                    setPickResource("");
                    setPickMandays("1");
                  },
                },
              );
            }}
          >
            Assign
          </Button>
        </div>
      )}

      <ul className="mt-3 space-y-1">
        {isLoading && (
          <li className="text-xs text-muted-foreground">Loading…</li>
        )}
        {!isLoading && assignments.length === 0 && (
          <li className="text-xs text-muted-foreground italic">
            No resources assigned to this task yet.
          </li>
        )}
        {assignments.map((a) => {
          const r = a.resource;
          const rate = r ? Number(r.rate_per_day) || 0 : 0;
          const mandays = Number(a.allocated_mandays) || 0;
          const cost = mandays * rate;
          return (
            <li
              key={a.id}
              className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-xs bg-background"
            >
              <div className="flex-1 min-w-0">
                <div className="font-medium truncate">
                  {r?.name ?? "(removed)"}
                </div>
                <div className="text-muted-foreground">
                  {r?.role ?? "—"} · {currency(rate)}/d
                </div>
              </div>
              <Input
                type="number"
                min="0"
                step="0.25"
                defaultValue={mandays}
                className="h-7 w-20 text-xs"
                onBlur={(e) => {
                  const v = Number(e.target.value);
                  if (!isFinite(v) || v < 0) return;
                  if (v === mandays) return;
                  updateMut.mutate({ id: a.id, mandays: v, rate });
                }}
              />
              <span className="w-24 text-right tabular-nums font-medium">
                {currency(cost)}
              </span>
              <Button
                size="icon"
                variant="ghost"
                className="size-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                onClick={() => removeMut.mutate(a.id)}
                title="Remove"
              >
                <Trash2 className="size-3.5" />
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
