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
import type { GlobalResource } from "./GlobalResourcePool";

type TaskResource = {
  id: string;
  allocated_mandays: number;
  total_cost: number | null;
  start_date: string | null;
  end_date: string | null;
  resource: GlobalResource | null;
};

import { formatCurrency as currency } from "@/lib/format";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { format, parseISO } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function TaskResourceSection({
  taskId,
  projectId,
}: {
  taskId: string;
  projectId: string;
}) {
  const qc = useQueryClient();
  const trKey = ["task-resources", taskId] as const;
  const globalResKey = ["global-resources"] as const;

  const { data: resources = [] } = useQuery<GlobalResource[]>({
    queryKey: globalResKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("global_resources")
        .select("id, name, role, rate_per_day")
        .order("name", { ascending: true });
      if (error) throw error;
      return (data ?? []) as GlobalResource[];
    },
  });

  const { data: assignments = [], isLoading } = useQuery<TaskResource[]>({
    queryKey: trKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("task_resources")
        .select(
          "id, allocated_mandays, total_cost, start_date, end_date, resource:global_resources(id, name, role, rate_per_day)",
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
    qc.invalidateQueries({ queryKey: ["all-task-resources"] });
  };

  const assignMut = useMutation({
    mutationFn: async (v: {
      resourceId: string;
      mandays: number;
      start: Date | undefined;
      end: Date | undefined;
    }) => {
      const res = resources.find((r) => r.id === v.resourceId);
      const rate = res ? Number(res.rate_per_day) || 0 : 0;
      const total = v.mandays * rate;
      const { error } = await supabase.from("task_resources").insert({
        task_id: taskId,
        resource_id: v.resourceId,
        allocated_mandays: v.mandays,
        total_cost: total,
        start_date: v.start ? format(v.start, "yyyy-MM-dd") : null,
        end_date: v.end ? format(v.end, "yyyy-MM-dd") : null,
      });
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (e: any) => toast.error(e?.message ?? "Failed to assign"),
  });

  const updateMut = useMutation({
    mutationFn: async (v: {
      id: string;
      mandays?: number;
      rate?: number;
      start_date?: string | null;
      end_date?: string | null;
    }) => {
      const updates: any = {};
      if (v.mandays !== undefined && v.rate !== undefined) {
        updates.allocated_mandays = v.mandays;
        updates.total_cost = v.mandays * v.rate;
      }
      if (v.start_date !== undefined) updates.start_date = v.start_date;
      if (v.end_date !== undefined) updates.end_date = v.end_date;

      const { error } = await supabase
        .from("task_resources")
        .update(updates)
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
  const [pickDateRange, setPickDateRange] = useState<{
    from: Date | undefined;
    to: Date | undefined;
  }>({
    from: undefined,
    to: undefined,
  });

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
        <div className="flex flex-col gap-2 border rounded-md p-3 bg-muted/20">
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
                        {currency(Number(r.rate_per_day) || 0)}/day
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="w-24">
              <label className="text-[11px] text-muted-foreground">Man-days</label>
              <Input
                type="number"
                min="0"
                step="0.25"
                value={pickMandays}
                onChange={(e) => setPickMandays(e.target.value)}
              />
            </div>
          </div>
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="text-[11px] text-muted-foreground">
                Work Dates (Optional)
              </label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant={"outline"}
                    className={cn(
                      "w-full justify-start text-left font-normal h-9",
                      !pickDateRange.from && "text-muted-foreground",
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {pickDateRange.from ? (
                      pickDateRange.to ? (
                        <>
                          {format(pickDateRange.from, "LLL dd, y")} -{" "}
                          {format(pickDateRange.to, "LLL dd, y")}
                        </>
                      ) : (
                        format(pickDateRange.from, "LLL dd, y")
                      )
                    ) : (
                      <span>Pick a date range</span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    initialFocus
                    mode="range"
                    defaultMonth={pickDateRange.from}
                    selected={pickDateRange}
                    onSelect={(v: any) => setPickDateRange(v ?? { from: undefined, to: undefined })}
                    numberOfMonths={2}
                  />
                </PopoverContent>
              </Popover>
            </div>
            <Button
              type="button"
              disabled={
                !pickResource ||
                !pickMandays ||
                Number(pickMandays) <= 0 ||
                assignMut.isPending
              }
              onClick={() => {
                assignMut.mutate(
                  {
                    resourceId: pickResource,
                    mandays: Number(pickMandays),
                    start: pickDateRange.from,
                    end: pickDateRange.to ?? pickDateRange.from,
                  },
                  {
                    onSuccess: () => {
                      setPickResource("");
                      setPickMandays("1");
                      setPickDateRange({ from: undefined, to: undefined });
                    },
                  },
                );
              }}
            >
              Assign
            </Button>
          </div>
        </div>
      )}

      <ul className="mt-3 space-y-2">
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
              className="flex flex-col gap-2 rounded-md border px-3 py-2 text-xs bg-background"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="font-medium truncate text-sm">
                    {r?.name ?? "(removed)"}
                  </div>
                  <div className="text-muted-foreground">
                    {r?.role ?? "—"} · {currency(rate)}/day
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-24 text-right tabular-nums font-medium text-sm">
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
                </div>
              </div>

              <div className="flex items-center gap-2 mt-1 border-t pt-2">
                <div className="flex items-center gap-1 w-[180px]">
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant={"outline"}
                        className={cn(
                          "w-full justify-start text-left font-normal h-7 text-xs px-2",
                          !a.start_date && "text-muted-foreground italic",
                        )}
                      >
                        <CalendarIcon className="mr-2 h-3 w-3" />
                        {a.start_date ? (
                          a.end_date && a.start_date !== a.end_date ? (
                            <>
                              {format(parseISO(a.start_date), "MMM d")} -{" "}
                              {format(parseISO(a.end_date), "MMM d, yyyy")}
                            </>
                          ) : (
                            format(parseISO(a.start_date), "MMM d, yyyy")
                          )
                        ) : (
                          <span>Task duration (Default)</span>
                        )}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        initialFocus
                        mode="range"
                        defaultMonth={a.start_date ? parseISO(a.start_date) : new Date()}
                        selected={{
                          from: a.start_date ? parseISO(a.start_date) : undefined,
                          to: a.end_date ? parseISO(a.end_date) : undefined,
                        }}
                        onSelect={(v: any) => {
                          const start = v?.from ? format(v.from, "yyyy-MM-dd") : null;
                          const end = v?.to ? format(v.to, "yyyy-MM-dd") : start;
                          updateMut.mutate({ id: a.id, start_date: start, end_date: end });
                        }}
                        numberOfMonths={1}
                      />
                    </PopoverContent>
                  </Popover>
                </div>
                <div className="flex-1 flex justify-end items-center gap-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase tracking-wider">Man-days</label>
                  <Input
                    type="number"
                    min="0"
                    step="0.25"
                    defaultValue={mandays}
                    className="h-7 w-16 text-xs text-right"
                    onBlur={(e) => {
                      const v = Number(e.target.value);
                      if (!isFinite(v) || v < 0) return;
                      if (v === mandays) return;
                      updateMut.mutate({ id: a.id, mandays: v, rate });
                    }}
                  />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
