import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarIcon } from "lucide-react";
import { format } from "date-fns";

import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { ALL_PRIORITIES } from "@/lib/status";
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
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";

const schema = z.object({
  title: z.string().trim().min(1, "Title is required").max(160),
  description: z.string().trim().max(2000).optional().or(z.literal("")),
  priority: z.enum(["low", "medium", "high", "critical"]),
  start_date: z.string().optional().or(z.literal("")),
  end_date: z.string().optional().or(z.literal("")),
  actual_end_date: z.string().optional().or(z.literal("")),
});

export type TaskFormValues = z.infer<typeof schema>;

export type TaskFormDefaults = Partial<TaskFormValues> & { id?: string };

function toISODate(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function DateField({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  const date = value ? new Date(`${value}T00:00:00`) : undefined;
  return (
    <FormItem>
      <FormLabel>{label}</FormLabel>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            className={cn(
              "w-full justify-start text-left font-normal",
              !date && "text-muted-foreground",
              disabled && "opacity-60 cursor-not-allowed",
            )}
          >
            <CalendarIcon className="mr-2 size-3.5" />
            {date ? format(date, "PPP") : <span>Pick a date</span>}
          </Button>
        </PopoverTrigger>
        {!disabled && (
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="single"
              selected={date}
              onSelect={(d) => onChange(d ? toISODate(d) : "")}
              initialFocus
              className={cn("p-3 pointer-events-auto")}
            />
          </PopoverContent>
        )}
      </Popover>
      <FormMessage />
    </FormItem>
  );
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  projectId: string;
  userId: string;
  /** When set, the saved task becomes a sub-task of this parent. */
  parentTaskId?: string | null;
  /** Initial values (used for edit, or to inherit parent dates on create). */
  defaults?: TaskFormDefaults;
  /** Title shown in the dialog header. */
  titleLabel?: string;
  /** When true, lock start/end pickers (used for parent tasks with sub-tasks). */
  lockDates?: boolean;
};

export function TaskFormDialog({
  open,
  onOpenChange,
  mode,
  projectId,
  userId,
  parentTaskId = null,
  defaults,
  titleLabel,
  lockDates = false,
}: Props) {
  const qc = useQueryClient();

  const initial: TaskFormValues = {
    title: defaults?.title ?? "",
    description: defaults?.description ?? "",
    priority: (defaults?.priority as TaskFormValues["priority"]) ?? "medium",
    start_date: defaults?.start_date ?? "",
    end_date: defaults?.end_date ?? "",
    actual_end_date: defaults?.actual_end_date ?? "",
  };

  const form = useForm<TaskFormValues>({
    resolver: zodResolver(schema),
    defaultValues: initial,
  });

  // Re-sync defaults whenever the dialog (re-)opens or target changes.
  useEffect(() => {
    if (open) form.reset(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    open,
    defaults?.id,
    defaults?.title,
    defaults?.start_date,
    defaults?.end_date,
    defaults?.actual_end_date,
  ]);

  const save = useMutation({
    mutationFn: async (v: TaskFormValues) => {
      const payload: Record<string, any> = {
        title: v.title,
        description: v.description || null,
        priority: v.priority,
        actual_end_date: v.actual_end_date || null,
      };
      if (!lockDates) {
        payload.start_date = v.start_date || null;
        payload.end_date = v.end_date || null;
      }
      if (mode === "edit" && defaults?.id) {
        const { error } = await supabase
          .from("tasks")
          .update(payload as any)
          .eq("id", defaults.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("tasks").insert({
          project_id: projectId,
          parent_task_id: parentTaskId,
          assignee: userId,
          created_by: userId,
          ...payload,
        } as any);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks", projectId] });
      qc.invalidateQueries({ queryKey: ["gantt-tasks", projectId] });
      qc.invalidateQueries({ queryKey: ["child-tasks"] });
      toast.success(mode === "edit" ? "Task updated" : "Task saved");
      form.reset();
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to save task"),
  });

  const headerTitle =
    titleLabel ?? (mode === "edit" ? "Edit task" : parentTaskId ? "New sub-task" : "New task");

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) form.reset();
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">{headerTitle}</DialogTitle>
          <DialogDescription>
            {parentTaskId
              ? "Sub-tasks share the same fields as parent tasks."
              : "All fields are required to schedule on the Timeline."}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit((v) => save.mutate(v))}
            className="space-y-4"
          >
            <FormField
              control={form.control}
              name="title"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Title</FormLabel>
                  <FormControl>
                    <Input placeholder="Task title" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Description</FormLabel>
                  <FormControl>
                    <Textarea rows={3} placeholder="Optional" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="priority"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Priority</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select priority" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {ALL_PRIORITIES.map((p) => (
                        <SelectItem key={p} value={p} className="capitalize">
                          {p}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="space-y-1.5">
              <div className="grid grid-cols-3 gap-3">
                <FormField
                  control={form.control}
                  name="start_date"
                  render={({ field }) => (
                    <DateField
                      label="Start date"
                      value={field.value ?? ""}
                      onChange={field.onChange}
                      disabled={lockDates}
                    />
                  )}
                />
                <FormField
                  control={form.control}
                  name="end_date"
                  render={({ field }) => (
                    <DateField
                      label="End date"
                      value={field.value ?? ""}
                      onChange={field.onChange}
                      disabled={lockDates}
                    />
                  )}
                />
                <FormField
                  control={form.control}
                  name="actual_end_date"
                  render={({ field }) => (
                    <DateField
                      label="Actual finish"
                      value={field.value ?? ""}
                      onChange={field.onChange}
                    />
                  )}
                />
              </div>
              {lockDates && (
                <p className="text-[11px] text-muted-foreground">
                  Dates are automatically calculated from sub-tasks.
                </p>
              )}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={save.isPending}>
                {save.isPending
                  ? "Saving…"
                  : mode === "edit"
                    ? "Save changes"
                    : "Save task"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
