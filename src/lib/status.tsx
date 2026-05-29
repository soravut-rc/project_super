import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** Central place for every status / priority / role colour in the app. */

type Tone =
  | "neutral"
  | "info"
  | "success"
  | "warning"
  | "destructive"
  | "primary";

const TONE_CLASS: Record<Tone, string> = {
  neutral:
    "bg-muted text-foreground/75 hover:bg-muted dark:text-foreground/80 ring-1 ring-inset ring-border/60",
  info:
    "bg-info/12 text-info hover:bg-info/12 dark:bg-info/20 dark:text-info ring-1 ring-inset ring-info/25",
  success:
    "bg-success/12 text-success hover:bg-success/12 dark:bg-success/20 dark:text-success ring-1 ring-inset ring-success/25",
  warning:
    "bg-warning/15 text-warning hover:bg-warning/15 dark:bg-warning/20 dark:text-warning ring-1 ring-inset ring-warning/30",
  destructive:
    "bg-destructive/12 text-destructive hover:bg-destructive/12 dark:bg-destructive/20 dark:text-destructive ring-1 ring-inset ring-destructive/25",
  primary:
    "bg-primary/12 text-primary hover:bg-primary/12 dark:bg-primary/20 dark:text-primary ring-1 ring-inset ring-primary/25",
};

export type ProjectStatus =
  | "planning"
  | "active"
  | "on_hold"
  | "completed"
  | "cancelled";

export const PROJECT_STATUS: Record<ProjectStatus, { label: string; tone: Tone }> = {
  planning: { label: "Planning", tone: "neutral" },
  active: { label: "Active", tone: "info" },
  on_hold: { label: "On hold", tone: "warning" },
  completed: { label: "Completed", tone: "success" },
  cancelled: { label: "Cancelled", tone: "destructive" },
};

export type TaskStatus =
  | "not_started"
  | "in_progress"
  | "blocked"
  | "delayed"
  | "completed";

export const TASK_STATUS: Record<TaskStatus, { label: string; tone: Tone }> = {
  not_started: { label: "Not started", tone: "neutral" },
  in_progress: { label: "In progress", tone: "info" },
  blocked: { label: "Blocked", tone: "destructive" },
  delayed: { label: "Delayed", tone: "warning" },
  completed: { label: "Completed", tone: "success" },
};

export type Priority = "low" | "medium" | "high" | "critical";

export const PRIORITY: Record<Priority, { label: string; tone: Tone }> = {
  low: { label: "Low", tone: "neutral" },
  medium: { label: "Medium", tone: "info" },
  high: { label: "High", tone: "warning" },
  critical: { label: "Critical", tone: "destructive" },
};

export type Role =
  | "admin"
  | "head_pm"
  | "pm"
  | "sales"
  | "presale"
  | "accounting"
  | "purchasing"
  | "executive"
  | "member";

export const ROLE: Record<Role, { label: string; tone: Tone }> = {
  admin: { label: "Admin", tone: "destructive" },
  head_pm: { label: "Head PM", tone: "info" },
  pm: { label: "PM", tone: "info" },
  sales: { label: "Sales", tone: "success" },
  presale: { label: "Presale", tone: "success" },
  accounting: { label: "Accounting", tone: "warning" },
  purchasing: { label: "Purchasing", tone: "warning" },
  executive: { label: "Executive", tone: "primary" },
  member: { label: "Member", tone: "neutral" },
};

function ToneBadge({
  tone,
  className,
  children,
}: {
  tone: Tone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Badge
      variant="secondary"
      className={cn("rounded-full border-transparent font-medium", TONE_CLASS[tone], className)}
    >
      {children}
    </Badge>
  );
}

export function StatusBadge({
  status,
  className,
}: {
  status: ProjectStatus;
  className?: string;
}) {
  const s = PROJECT_STATUS[status] ?? { label: status, tone: "neutral" as Tone };
  return <ToneBadge tone={s.tone} className={className}>{s.label}</ToneBadge>;
}

export function TaskStatusBadge({
  status,
  className,
}: {
  status: TaskStatus;
  className?: string;
}) {
  const s = TASK_STATUS[status] ?? { label: status, tone: "neutral" as Tone };
  return <ToneBadge tone={s.tone} className={className}>{s.label}</ToneBadge>;
}

export function PriorityBadge({
  priority,
  className,
}: {
  priority: Priority;
  className?: string;
}) {
  const p = PRIORITY[priority] ?? { label: priority, tone: "neutral" as Tone };
  return <ToneBadge tone={p.tone} className={className}>{p.label}</ToneBadge>;
}

export function RoleBadge({
  role,
  className,
  children,
}: {
  role: Role;
  className?: string;
  children?: React.ReactNode;
}) {
  const r = ROLE[role] ?? { label: role, tone: "neutral" as Tone };
  return (
    <ToneBadge tone={r.tone} className={cn("gap-1", className)}>
      {r.label}
      {children}
    </ToneBadge>
  );
}

export const ALL_ROLES = Object.keys(ROLE) as Role[];
export const ALL_PRIORITIES = Object.keys(PRIORITY) as Priority[];
export const ALL_TASK_STATUSES = Object.keys(TASK_STATUS) as TaskStatus[];
