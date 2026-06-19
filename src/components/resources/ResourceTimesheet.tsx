import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO, startOfWeek, addDays, isSameDay, isWithinInterval } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import type { GlobalResource } from "./GlobalResourcePool";
import { ChevronLeft, ChevronRight, ZoomIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type TimesheetTask = {
  id: string;
  task_id: string;
  resource_id: string;
  allocated_mandays: number;
  tasks: {
    title: string;
    start_date: string | null;
    end_date: string | null;
    projects: {
      name: string;
      code: string;
    } | null;
  } | null;
};

export function ResourceTimesheet() {
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [viewRange, setViewRange] = useState<number>(14);
  const [cellWidth, setCellWidth] = useState<number>(100);

  const { data: resources = [], isLoading: resLoading } = useQuery<GlobalResource[]>({
    queryKey: ["global-resources"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("global_resources")
        .select("id, name, role, rate_per_day")
        .order("name", { ascending: true });
      if (error) throw error;
      return (data ?? []) as GlobalResource[];
    },
  });

  const { data: assignments = [], isLoading: asgLoading } = useQuery<TimesheetTask[]>({
    queryKey: ["all-task-resources"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("task_resources")
        .select(`
          id,
          task_id,
          resource_id,
          allocated_mandays,
          start_date,
          end_date,
          tasks (
            title,
            start_date,
            end_date,
            projects (
              name,
              code
            )
          )
        `);
      if (error) throw error;
      return (data ?? []) as any as TimesheetTask[];
    },
  });

  const isLoading = resLoading || asgLoading;

  // Generate view starting from the current week
  const startDate = startOfWeek(currentDate, { weekStartsOn: 1 }); // Start on Monday
  const days = Array.from({ length: viewRange }).map((_, i) => addDays(startDate, i));

  const prevPeriod = () => setCurrentDate(addDays(startDate, -viewRange));
  const nextPeriod = () => setCurrentDate(addDays(startDate, viewRange));
  const today = () => setCurrentDate(new Date());

  return (
    <div className="space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-lg">Resource Allocation Timesheet</h2>
          <p className="text-xs text-muted-foreground">
            Track resource assignments across projects over time.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 mr-2">
            <ZoomIn className="h-4 w-4 text-muted-foreground" />
            <Slider
              value={[cellWidth]}
              onValueChange={(v) => setCellWidth(v[0])}
              min={40}
              max={200}
              step={10}
              className="w-24"
            />
          </div>
          
          <Select value={String(viewRange)} onValueChange={(v) => setViewRange(Number(v))}>
            <SelectTrigger className="h-8 w-[110px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">1 Week</SelectItem>
              <SelectItem value="14">2 Weeks</SelectItem>
              <SelectItem value="30">1 Month</SelectItem>
              <SelectItem value="60">2 Months</SelectItem>
            </SelectContent>
          </Select>

          <Button variant="outline" size="sm" onClick={today}>
            Today
          </Button>
          <div className="flex items-center gap-1 border rounded-md">
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={prevPeriod}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <div className="text-sm font-medium px-2 whitespace-nowrap min-w-[150px] text-center">
              {format(days[0], "MMM d")} - {format(days[days.length - 1], "MMM d, yyyy")}
            </div>
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={nextPeriod}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      <div className="rounded-xl border bg-card shadow-[var(--shadow-card)] overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium min-w-[200px] border-r sticky left-0 bg-muted/50 z-10">Resource</th>
              {days.map((day, i) => (
                <th
                  key={i}
                  style={{ minWidth: `${cellWidth}px` }}
                  className={`px-2 py-3 font-medium border-r text-center ${
                    isSameDay(day, new Date()) ? "bg-primary/10 text-primary" : ""
                  }`}
                >
                  <div className="font-semibold">{format(day, "E")}</div>
                  <div className="text-muted-foreground font-normal">{format(day, "MMM d")}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading && (
              <tr>
                <td colSpan={15} className="text-center py-10 text-muted-foreground">
                  Loading timesheet...
                </td>
              </tr>
            )}
            {!isLoading && resources.length === 0 && (
              <tr>
                <td colSpan={15} className="text-center py-10 text-muted-foreground">
                  No resources available.
                </td>
              </tr>
            )}
            {resources.map((res) => {
              const resAssignments = assignments.filter((a) => a.resource_id === res.id);
              
              return (
                <tr key={res.id} className="hover:bg-muted/50 transition-colors">
                  <td className="px-4 py-4 border-r align-top sticky left-0 bg-card z-10 shadow-[1px_0_0_0_#e5e7eb] dark:shadow-[1px_0_0_0_#27272a]">
                    <div className="font-medium text-foreground">{res.name}</div>
                    <div className="text-xs text-muted-foreground mt-1">
                      {res.role || "No role"}
                    </div>
                  </td>
                  {days.map((day, i) => {
                    // Find assignments active on this day
                    const activeAssignments = resAssignments.filter((a: any) => {
                      const effStart = a.start_date || a.tasks?.start_date;
                      const effEnd = a.end_date || a.tasks?.end_date;
                      
                      if (!effStart || !effEnd) return false;
                      const sDate = parseISO(effStart);
                      const eDate = parseISO(effEnd);
                      // Adding timezone robustness by just checking if it falls in interval conceptually
                      try {
                        return isWithinInterval(day, { start: sDate, end: eDate });
                      } catch {
                        return false;
                      }
                    });

                    const isToday = isSameDay(day, new Date());

                    return (
                      <td
                        key={i}
                        className={`p-1 border-r align-top ${
                          isToday ? "bg-primary/5" : ""
                        }`}
                      >
                        <div className="flex flex-col gap-1">
                          {activeAssignments.map((asg) => (
                            <div
                              key={asg.id}
                              className="text-[10px] bg-primary/10 text-primary rounded px-1.5 py-1 leading-tight truncate border border-primary/20"
                              title={`${asg.tasks?.projects?.name}: ${asg.tasks?.title} (${asg.allocated_mandays} mandays)`}
                            >
                              <div className="font-semibold">{asg.tasks?.projects?.code}</div>
                              <div className="truncate opacity-90">{asg.tasks?.title}</div>
                            </div>
                          ))}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
