import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/format";
import { Activity, MessageSquareText } from "lucide-react";

type ProjectRAG = {
  id: string;
  name: string;
  managerName?: string;
  progress: number;
  budget: number;
  spent: number;
  spi: number;
  cpi: number;
  latestLog?: { content: string; date: string } | null;
};

export function PortfolioRAGTable({ projects }: { projects: ProjectRAG[] }) {
  const getRAG = (index: number) => {
    if (index >= 0.95) return { color: "bg-green-500/10 text-green-700 dark:text-green-400", label: "Green" };
    if (index >= 0.8) return { color: "bg-amber-500/10 text-amber-700 dark:text-amber-400", label: "Amber" };
    return { color: "bg-red-500/10 text-red-700 dark:text-red-400", label: "Red" };
  };

  const truncate = (str: string, max: number) => str.length > max ? str.substring(0, max) + "..." : str;

  return (
    <div className="rounded-xl border bg-card overflow-hidden h-full">
      <div className="p-4 border-b flex items-center gap-2">
        <Activity className="h-5 w-5 text-muted-foreground" />
        <h3 className="font-medium">Portfolio RAG Status</h3>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Project</TableHead>
              <TableHead>Latest Update</TableHead>
              <TableHead>Progress</TableHead>
              <TableHead>Schedule (SPI)</TableHead>
              <TableHead>Cost (CPI)</TableHead>
              <TableHead className="text-right">Budget</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {projects.map((p) => {
              const schedule = getRAG(p.spi);
              const cost = getRAG(p.cpi);
              return (
                <TableRow key={p.id}>
                  <TableCell>
                    <div className="font-medium whitespace-nowrap">{p.name}</div>
                    {p.managerName && <div className="text-xs text-muted-foreground">{p.managerName}</div>}
                  </TableCell>
                  <TableCell className="max-w-[200px]">
                    {p.latestLog ? (
                      <div className="flex items-start gap-1.5" title={p.latestLog.content}>
                        <MessageSquareText className="h-3.5 w-3.5 text-muted-foreground shrink-0 mt-0.5" />
                        <div>
                          <p className="text-xs text-muted-foreground truncate">{truncate(p.latestLog.content, 40)}</p>
                          <p className="text-[10px] text-muted-foreground/60">{new Date(p.latestLog.date).toLocaleDateString()}</p>
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground/50 italic">No recent updates</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2 min-w-[80px]">
                      <div className="h-2 w-full max-w-[4rem] bg-muted rounded-full overflow-hidden">
                        <div className="h-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, p.progress))}%` }} />
                      </div>
                      <span className="text-xs text-muted-foreground">{Math.round(p.progress)}%</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={`border-0 ${schedule.color} whitespace-nowrap`}>
                      {schedule.label} ({p.spi.toFixed(2)})
                  </Badge>
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className={`border-0 ${cost.color}`}>
                    {cost.label} ({p.cpi.toFixed(2)})
                  </Badge>
                </TableCell>
                <TableCell className="text-right text-sm">
                  <div>{formatCurrency(p.budget)}</div>
                  <div className="text-xs text-muted-foreground">Spent: {formatCurrency(p.spent)}</div>
                </TableCell>
              </TableRow>
            );
          })}
          {projects.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="text-center py-6 text-muted-foreground">No projects found</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      </div>
    </div>
  );
}
