import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { format } from "date-fns";
import { CalendarIcon, MessageSquare, Plus, Trash2 } from "lucide-react";

import { ProgressLogFeed } from "@/components/progress/ProgressLogFeed";

import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type Heat = { probability: number; impact: number; score: number; total_risks: number };
type Risk = {
  id: string;
  project_id: string;
  title: string;
  category: string | null;
  probability: number;
  impact: number;
  mitigation_plan: string | null;
  owner_id: string | null;
  status: string | null;
  due_date: string | null;
};
type Profile = { id: string; full_name: string | null; email: string | null };

const STATUSES = ["Open", "Mitigating", "Closed"] as const;
const CATEGORIES = ["Technical", "Schedule", "Cost", "Resource", "External", "Other"] as const;

function scoreColor(score: number) {
  if (score <= 4) return "bg-emerald-500";
  if (score <= 9) return "bg-yellow-400";
  if (score <= 14) return "bg-orange-500";
  return "bg-red-600";
}
function severityLabel(score: number): { label: string; cls: string } {
  if (score <= 4) return { label: "Low", cls: "bg-emerald-500 text-white hover:bg-emerald-500" };
  if (score <= 9) return { label: "Medium", cls: "bg-yellow-400 text-black hover:bg-yellow-400" };
  if (score <= 14) return { label: "High", cls: "bg-orange-500 text-white hover:bg-orange-500" };
  return { label: "Critical", cls: "bg-red-600 text-white hover:bg-red-600" };
}

const formSchema = z.object({
  title: z.string().min(1, "Title is required"),
  category: z.string().min(1),
  probability: z.coerce.number().int().min(1).max(5),
  impact: z.coerce.number().int().min(1).max(5),
  status: z.string().min(1),
  owner_id: z.string().optional().nullable(),
  due_date: z.date().optional().nullable(),
  mitigation_plan: z.string().optional().nullable(),
});
type FormVals = z.infer<typeof formSchema>;

export function RiskRegister({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [logsRisk, setLogsRisk] = useState<Risk | null>(null);

  const { data: heat = [] } = useQuery<Heat[]>({
    queryKey: ["risk_heatmap", projectId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("risk_heatmap_data")
        .select("probability, impact, score, total_risks")
        .eq("project_id", projectId);
      if (error) throw error;
      return (data ?? []) as Heat[];
    },
  });

  const { data: risks = [] } = useQuery<Risk[]>({
    queryKey: ["project_risks", projectId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("project_risks")
        .select(
          "id, project_id, title, category, probability, impact, mitigation_plan, owner_id, status, due_date",
        )
        .eq("project_id", projectId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Risk[];
    },
  });

  const { data: profiles = [] } = useQuery<Profile[]>({
    queryKey: ["profiles_min"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email");
      if (error) throw error;
      return (data ?? []) as Profile[];
    },
  });

  const heatMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const h of heat) m.set(`${h.probability}-${h.impact}`, h.total_risks);
    return m;
  }, [heat]);

  const ownerName = (id: string | null) => {
    if (!id) return "—";
    const p = profiles.find((p) => p.id === id);
    return p?.full_name || p?.email || "—";
  };

  const createRisk = useMutation({
    mutationFn: async (v: FormVals) => {
      const payload = {
        project_id: projectId,
        title: v.title,
        category: v.category,
        probability: v.probability,
        impact: v.impact,
        status: v.status,
        owner_id: v.owner_id || null,
        due_date: v.due_date ? format(v.due_date, "yyyy-MM-dd") : null,
        mitigation_plan: v.mitigation_plan || null,
      };
      const { error } = await (supabase as any).from("project_risks").insert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Risk added");
      qc.invalidateQueries({ queryKey: ["project_risks", projectId] });
      qc.invalidateQueries({ queryKey: ["risk_heatmap", projectId] });
      setOpen(false);
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to add risk"),
  });

  const deleteRisk = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from("project_risks").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Risk deleted");
      qc.invalidateQueries({ queryKey: ["project_risks", projectId] });
      qc.invalidateQueries({ queryKey: ["risk_heatmap", projectId] });
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to delete"),
  });

  // Rows: probability 5 at top → 1 at bottom; Columns: impact 1 → 5
  const probRows = [5, 4, 3, 2, 1];
  const impactCols = [1, 2, 3, 4, 5];

  return (
    <div className="space-y-8">
      {/* Heatmap */}
      <section className="rounded-xl border bg-surface p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold">Risk Heatmap (5×5)</h3>
            <p className="text-xs text-muted-foreground">
              Open risks aggregated by probability × impact.
            </p>
          </div>
          <AddRiskDialog
            open={open}
            onOpenChange={setOpen}
            profiles={profiles}
            onSubmit={(v) => createRisk.mutate(v)}
            submitting={createRisk.isPending}
          />
        </div>

        <div className="flex gap-3">
          {/* Y axis label */}
          <div className="flex items-center">
            <div className="-rotate-90 text-xs font-medium text-muted-foreground whitespace-nowrap">
              Probability →
            </div>
          </div>

          <div className="flex-1">
            <div className="grid grid-cols-[auto_1fr] gap-2">
              {/* probability labels + grid */}
              <div className="grid grid-rows-5 gap-1.5">
                {probRows.map((p) => (
                  <div
                    key={p}
                    className="flex h-16 w-6 items-center justify-center text-xs font-semibold text-muted-foreground"
                  >
                    {p}
                  </div>
                ))}
              </div>

              <div className="grid grid-rows-5 gap-1.5">
                {probRows.map((p) => (
                  <div key={p} className="grid grid-cols-5 gap-1.5">
                    {impactCols.map((i) => {
                      const score = p * i;
                      const count = heatMap.get(`${p}-${i}`) ?? 0;
                      return (
                        <div
                          key={i}
                          className={cn(
                            "relative flex h-16 items-center justify-center rounded-md text-white shadow-sm",
                            scoreColor(score),
                          )}
                          title={`Probability ${p} × Impact ${i} = ${score}`}
                        >
                          <span className="text-lg font-bold drop-shadow">
                            {count > 0 ? count : ""}
                          </span>
                          <span className="absolute bottom-0.5 right-1 text-[10px] opacity-70">
                            {score}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            {/* X axis labels */}
            <div className="mt-2 grid grid-cols-[auto_1fr] gap-2">
              <div className="w-6" />
              <div className="grid grid-cols-5 gap-1.5">
                {impactCols.map((i) => (
                  <div
                    key={i}
                    className="text-center text-xs font-semibold text-muted-foreground"
                  >
                    {i}
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-1 text-center text-xs font-medium text-muted-foreground">
              Impact →
            </div>
          </div>
        </div>

        {/* Legend */}
        <div className="mt-4 flex flex-wrap items-center gap-3 text-xs">
          <LegendSwatch cls="bg-emerald-500" label="Low (1-4)" />
          <LegendSwatch cls="bg-yellow-400" label="Medium (5-9)" />
          <LegendSwatch cls="bg-orange-500" label="High (10-14)" />
          <LegendSwatch cls="bg-red-600" label="Critical (15-25)" />
        </div>
      </section>

      {/* Table */}
      <section className="rounded-xl border bg-surface">
        <div className="border-b px-5 py-3">
          <h3 className="text-base font-semibold">Risk Register</h3>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">#</TableHead>
              <TableHead>Title</TableHead>
              <TableHead>Category</TableHead>
              <TableHead className="text-center">Prob</TableHead>
              <TableHead className="text-center">Impact</TableHead>
              <TableHead className="text-center">Score</TableHead>
              <TableHead>Severity</TableHead>
              <TableHead>Owner</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Due</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {risks.length === 0 ? (
              <TableRow>
                <TableCell colSpan={11} className="py-10 text-center text-muted-foreground">
                  No risks logged yet.
                </TableCell>
              </TableRow>
            ) : (
              risks.map((r, idx) => {
                const score = r.probability * r.impact;
                const sev = severityLabel(score);
                return (
                  <TableRow key={r.id}>
                    <TableCell className="text-muted-foreground">{idx + 1}</TableCell>
                    <TableCell className="font-medium">{r.title}</TableCell>
                    <TableCell>{r.category ?? "—"}</TableCell>
                    <TableCell className="text-center">{r.probability}</TableCell>
                    <TableCell className="text-center">{r.impact}</TableCell>
                    <TableCell className="text-center font-semibold">{score}</TableCell>
                    <TableCell>
                      <Badge className={sev.cls}>{sev.label}</Badge>
                    </TableCell>
                    <TableCell>{ownerName(r.owner_id)}</TableCell>
                    <TableCell>{r.status ?? "Open"}</TableCell>
                    <TableCell>{r.due_date ?? "—"}</TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-0.5">
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => setLogsRisk(r)}
                          aria-label="Mitigation logs"
                          title="Mitigation logs"
                        >
                          <MessageSquare className="size-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => deleteRisk.mutate(r.id)}
                          aria-label="Delete risk"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </section>

      <Dialog open={!!logsRisk} onOpenChange={(o) => !o && setLogsRisk(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Mitigation Logs</DialogTitle>
            <DialogDescription>{logsRisk?.title}</DialogDescription>
          </DialogHeader>
          {logsRisk && (
            <ProgressLogFeed
              projectId={projectId}
              logType="Risk"
              targetId={logsRisk.id}
              label="Mitigation Logs"
              placeholder="Log a mitigation action…"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function LegendSwatch({ cls, label }: { cls: string; label: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className={cn("inline-block size-3 rounded", cls)} />
      <span className="text-muted-foreground">{label}</span>
    </div>
  );
}

function AddRiskDialog({
  open,
  onOpenChange,
  profiles,
  onSubmit,
  submitting,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  profiles: Profile[];
  onSubmit: (v: FormVals) => void;
  submitting: boolean;
}) {
  const form = useForm<FormVals>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      title: "",
      category: "Technical",
      probability: 3,
      impact: 3,
      status: "Open",
      owner_id: null,
      due_date: null,
      mitigation_plan: "",
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) form.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1.5">
          <Plus className="size-3.5" /> Add risk
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>New risk</DialogTitle>
          <DialogDescription>Log a new risk with probability and impact (1-5).</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit((v) => onSubmit(v))}
            className="space-y-4"
          >
            <FormField
              control={form.control}
              name="title"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Title</FormLabel>
                  <FormControl>
                    <Input placeholder="Risk title" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="category"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Category</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {CATEGORIES.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="status"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Status</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {STATUSES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {s}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="probability"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Probability (1-5)</FormLabel>
                    <Select
                      onValueChange={(v) => field.onChange(Number(v))}
                      value={String(field.value)}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <SelectItem key={n} value={String(n)}>
                            {n}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="impact"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Impact (1-5)</FormLabel>
                    <Select
                      onValueChange={(v) => field.onChange(Number(v))}
                      value={String(field.value)}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <SelectItem key={n} value={String(n)}>
                            {n}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="owner_id"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Owner</FormLabel>
                    <Select
                      onValueChange={(v) => field.onChange(v === "__none__" ? null : v)}
                      value={field.value ?? "__none__"}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="__none__">Unassigned</SelectItem>
                        {profiles.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.full_name || p.email || p.id.slice(0, 8)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="due_date"
                render={({ field }) => (
                  <FormItem className="flex flex-col">
                    <FormLabel>Due date</FormLabel>
                    <Popover>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            type="button"
                            variant="outline"
                            className={cn(
                              "h-9 justify-start font-normal",
                              !field.value && "text-muted-foreground",
                            )}
                          >
                            <CalendarIcon className="mr-2 size-4" />
                            {field.value ? format(field.value, "yyyy-MM-dd") : "Pick a date"}
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={field.value ?? undefined}
                          onSelect={(d) => field.onChange(d ?? null)}
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="mitigation_plan"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Mitigation plan</FormLabel>
                  <FormControl>
                    <Textarea
                      rows={3}
                      placeholder="How will this risk be mitigated?"
                      {...field}
                      value={field.value ?? ""}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving…" : "Save risk"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
