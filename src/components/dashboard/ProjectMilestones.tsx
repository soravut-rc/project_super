import { CalendarDays } from "lucide-react";
import { format } from "date-fns";

type ProjectTimeline = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  progress: number;
};

export function ProjectMilestones({ projects }: { projects: ProjectTimeline[] }) {
  // Find min and max dates to draw the timeline scale
  const validProjects = projects.filter(p => p.startDate && p.endDate);
  
  if (validProjects.length === 0) {
    return (
      <div className="rounded-xl border bg-card p-6 text-center text-muted-foreground">
        No project timelines available
      </div>
    );
  }

  const minDate = new Date(Math.min(...validProjects.map(p => new Date(p.startDate).getTime())));
  const maxDate = new Date(Math.max(...validProjects.map(p => new Date(p.endDate).getTime())));
  const totalDuration = maxDate.getTime() - minDate.getTime();
  const today = new Date();

  return (
    <div className="rounded-xl border bg-card overflow-hidden">
      <div className="p-4 border-b flex items-center gap-2">
        <CalendarDays className="h-5 w-5 text-muted-foreground" />
        <h3 className="font-medium">High-Level Timeline</h3>
      </div>
      <div className="p-4 space-y-4">
        {validProjects.slice(0, 5).map((p) => {
          const start = new Date(p.startDate);
          const end = new Date(p.endDate);
          const leftPct = ((start.getTime() - minDate.getTime()) / totalDuration) * 100;
          const widthPct = ((end.getTime() - start.getTime()) / totalDuration) * 100;
          const isOverdue = end < today && p.progress < 100;

          return (
            <div key={p.id} className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-medium truncate pr-2 w-32">{p.name}</span>
                <span className="text-muted-foreground">
                  {format(start, "MMM d")} - {format(end, "MMM d, yyyy")}
                </span>
              </div>
              <div className="relative h-6 bg-muted/50 rounded-md">
                <div 
                  className={`absolute h-full rounded-md ${isOverdue ? 'bg-red-500/20 border border-red-500/50' : 'bg-primary/20 border border-primary/50'} flex items-center px-2`}
                  style={{ left: `${leftPct}%`, width: `${Math.max(2, widthPct)}%` }}
                >
                  <div 
                    className={`h-1.5 rounded-full ${isOverdue ? 'bg-red-500' : 'bg-primary'}`} 
                    style={{ width: `${Math.max(0, Math.min(100, p.progress))}%` }} 
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
