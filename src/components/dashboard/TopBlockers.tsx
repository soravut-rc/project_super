import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

type BlockerTask = {
  id: string;
  name: string;
  projectName: string;
  endDate: string;
  status: string;
  priority: string;
};

export function TopBlockers({ tasks }: { tasks: BlockerTask[] }) {
  // Sort tasks: overdue first, then blocked, then by priority
  const today = new Date();
  
  const sorted = [...tasks].sort((a, b) => {
    const aEnd = new Date(a.endDate);
    const bEnd = new Date(b.endDate);
    const aOverdue = aEnd < today;
    const bOverdue = bEnd < today;
    
    if (aOverdue && !bOverdue) return -1;
    if (!aOverdue && bOverdue) return 1;
    
    if (a.status === "blocked" && b.status !== "blocked") return -1;
    if (a.status !== "blocked" && b.status === "blocked") return 1;
    
    return aEnd.getTime() - bEnd.getTime();
  }).slice(0, 5); // Take top 5

  return (
    <div className="rounded-xl border bg-card overflow-hidden">
      <div className="p-4 border-b flex items-center justify-between">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-5 w-5 text-destructive" />
          <h3 className="font-medium text-destructive">Top Blockers & Critical Tasks</h3>
        </div>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Task</TableHead>
            <TableHead>Project</TableHead>
            <TableHead>Due</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sorted.map((t) => {
            const isOverdue = new Date(t.endDate) < today;
            return (
              <TableRow key={t.id}>
                <TableCell>
                  <div className="font-medium line-clamp-1">{t.name}</div>
                  <div className="flex gap-1 mt-1">
                    {isOverdue && <Badge variant="destructive" className="text-[10px] px-1 h-4">OVERDUE</Badge>}
                    {t.status === "blocked" && <Badge variant="secondary" className="text-[10px] px-1 h-4 bg-orange-500/20 text-orange-600">BLOCKED</Badge>}
                    {t.priority === "high" && <Badge variant="outline" className="text-[10px] px-1 h-4 border-red-500/30 text-red-600">High Prio</Badge>}
                  </div>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground line-clamp-1">
                  {t.projectName}
                </TableCell>
                <TableCell className="text-right text-xs whitespace-nowrap">
                  {isOverdue ? (
                    <span className="text-destructive font-medium">
                      {formatDistanceToNow(new Date(t.endDate))} ago
                    </span>
                  ) : (
                    <span className="text-muted-foreground">
                      in {formatDistanceToNow(new Date(t.endDate))}
                    </span>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
          {sorted.length === 0 && (
            <TableRow>
              <TableCell colSpan={3} className="text-center py-6 text-muted-foreground">
                No critical blockers found. Great job!
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
