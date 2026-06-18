import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  useDroppable,
  useDraggable,
  closestCorners,
  DragOverlay,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { format } from "date-fns";
import { toast } from "sonner";
import { CalendarIcon, Plus, Upload, X } from "lucide-react";

import { ProgressLogFeed } from "@/components/progress/ProgressLogFeed";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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

const STATUSES = ["Open", "In Progress", "Ready for Review", "Closed"] as const;
type IssueStatus = (typeof STATUSES)[number];
const RESOLVED_STATUSES: IssueStatus[] = ["Ready for Review", "Closed"];

const SEVERITIES = ["Low", "Medium", "High", "Blocker"] as const;
type Severity = (typeof SEVERITIES)[number];

const SEVERITY_STYLES: Record<Severity, string> = {
  Blocker: "bg-red-500 text-white hover:bg-red-500",
  High: "bg-orange-500 text-white hover:bg-orange-500",
  Medium: "bg-yellow-500 text-black hover:bg-yellow-500",
  Low: "bg-blue-500 text-white hover:bg-blue-500",
};

type Issue = {
  id: string;
  project_id: string;
  title: string;
  description: string | null;
  severity: Severity;
  status: IssueStatus;
  defect_image_urls: string[] | null;
  resolved_image_urls: string[] | null;
  reporter_id: string | null;
  assignee_id: string | null;
  due_date: string | null;
};

type Profile = { id: string; full_name: string | null; email: string | null; avatar_url: string | null };

function toISODate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Signed URL hook with simple cache
function useSignedUrls(paths: string[]) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    let cancelled = false;
    const missing = paths.filter((p) => p && !urls[p]);
    if (missing.length === 0) return;
    (async () => {
      const { data } = await supabase.storage
        .from("issue_images")
        .createSignedUrls(missing, 3600);
      if (cancelled || !data) return;
      const next: Record<string, string> = {};
      for (const r of data) {
        if (r.path && r.signedUrl) next[r.path] = r.signedUrl;
      }
      setUrls((u) => ({ ...u, ...next }));
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paths.join("|")]);
  return urls;
}

export function IssueBoard({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Issue | null>(null);
  const [viewing, setViewing] = useState<Issue | null>(null);
  const [resolveTarget, setResolveTarget] = useState<{ issue: Issue; status: IssueStatus } | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);

  const { data: issues = [] } = useQuery<Issue[]>({
    queryKey: ["issues", projectId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("project_issues" as any)
        .select("*")
        .eq("project_id", projectId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as any;
    },
  });

  const { data: profiles = [] } = useQuery<Profile[]>({
    queryKey: ["profiles-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, avatar_url")
        .order("full_name");
      if (error) throw error;
      return (data ?? []) as any;
    },
  });

  const profileById = useMemo(() => {
    const m: Record<string, Profile> = {};
    for (const p of profiles) m[p.id] = p;
    return m;
  }, [profiles]);

  const byStatus = useMemo(() => {
    const m: Record<IssueStatus, Issue[]> = { "Open": [], "In Progress": [], "Ready for Review": [], "Closed": [] };
    for (const i of issues) if (m[i.status]) m[i.status].push(i);
    return m;
  }, [issues]);

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: IssueStatus }) => {
      const { error } = await supabase
        .from("project_issues" as any)
        .update({ status })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["issues", projectId] }),
    onError: (e: any) => toast.error(e?.message ?? "Failed to update"),
  });

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  function handleDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id));
  }

  function handleDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const { active, over } = e;
    if (!over) return;
    const issue = issues.find((i) => i.id === active.id);
    if (!issue) return;
    const newStatus = String(over.id) as IssueStatus;
    if (!STATUSES.includes(newStatus) || issue.status === newStatus) return;

    if (RESOLVED_STATUSES.includes(newStatus) && (!issue.resolved_image_urls || issue.resolved_image_urls.length === 0)) {
      setResolveTarget({ issue, status: newStatus });
      return;
    }
    updateStatus.mutate({ id: issue.id, status: newStatus });
  }

  const activeIssue = activeId ? issues.find((i) => i.id === activeId) ?? null : null;

  return (
    <div>
      <div className="flex justify-end mb-3">
        <Button size="sm" onClick={() => setAdding(true)}>
          <Plus className="size-3.5" /> New issue
        </Button>
      </div>

      <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {STATUSES.map((s) => (
            <IssueColumn
              key={s}
              status={s}
              issues={byStatus[s]}
              profileById={profileById}
              onCardClick={(i) => setViewing(i)}
            />
          ))}
        </div>
        <DragOverlay>
          {activeIssue ? <IssueCard issue={activeIssue} profileById={profileById} dragging /> : null}
        </DragOverlay>
      </DndContext>

      {adding && user && (
        <IssueFormDialog
          open={adding}
          onOpenChange={setAdding}
          projectId={projectId}
          userId={user.id}
          profiles={profiles}
        />
      )}

      {editing && user && (
        <IssueFormDialog
          open={!!editing}
          onOpenChange={(o) => !o && setEditing(null)}
          projectId={projectId}
          userId={user.id}
          profiles={profiles}
          issue={editing}
        />
      )}

      {viewing && (
        <IssueViewDialog
          issue={viewing}
          open={!!viewing}
          onOpenChange={(o) => !o && setViewing(null)}
          profileById={profileById}
          onEdit={() => { setEditing(viewing); setViewing(null); }}
        />
      )}

      {resolveTarget && (
        <ResolveIssueDialog
          open={!!resolveTarget}
          onOpenChange={(o) => !o && setResolveTarget(null)}
          issue={resolveTarget.issue}
          targetStatus={resolveTarget.status}
          onDone={() => {
            setResolveTarget(null);
            qc.invalidateQueries({ queryKey: ["issues", projectId] });
          }}
        />
      )}
    </div>
  );
}

function IssueColumn({
  status, issues, profileById, onCardClick,
}: {
  status: IssueStatus;
  issues: Issue[];
  profileById: Record<string, Profile>;
  onCardClick: (i: Issue) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "rounded-xl border bg-muted/30 min-h-[400px] flex flex-col transition-colors",
        isOver && "ring-2 ring-ring/40",
      )}
    >
      <div className="flex items-center justify-between px-3 py-2.5 border-b">
        <span className="text-sm font-medium">{status}</span>
        <span className="text-xs text-muted-foreground tabular-nums">{issues.length}</span>
      </div>
      <div className="p-2 space-y-2 flex-1">
        {issues.length === 0 && (
          <div className="text-[11px] text-muted-foreground text-center py-6 italic">
            No issues
          </div>
        )}
        {issues.map((i) => (
          <DraggableIssueCard key={i.id} issue={i} profileById={profileById} onClick={() => onCardClick(i)} />
        ))}
      </div>
    </div>
  );
}

function DraggableIssueCard({ issue, profileById, onClick }: { issue: Issue; profileById: Record<string, Profile>; onClick: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: issue.id });
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined;
  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={(e) => {
        // only fire click when not dragging
        if (!isDragging) onClick();
        e.stopPropagation();
      }}
      className={cn(isDragging && "opacity-40")}
    >
      <IssueCard issue={issue} profileById={profileById} />
    </div>
  );
}

function IssueCard({ issue, profileById, dragging }: { issue: Issue; profileById: Record<string, Profile>; dragging?: boolean }) {
  const firstPath = issue.defect_image_urls?.[0];
  const urls = useSignedUrls(firstPath ? [firstPath] : []);
  const assignee = issue.assignee_id ? profileById[issue.assignee_id] : null;
  return (
    <div className={cn("rounded-lg border bg-background p-3 shadow-sm cursor-pointer hover:bg-accent/30 transition-colors", dragging && "shadow-lg")}>
      <div className="flex items-start gap-2">
        {firstPath && urls[firstPath] && (
          <img src={urls[firstPath]} alt="" className="size-12 rounded object-cover shrink-0" />
        )}
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium leading-snug truncate">{issue.title}</div>
          <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
            <Badge className={cn("text-[10px]", SEVERITY_STYLES[issue.severity])}>{issue.severity}</Badge>
            {issue.due_date && (
              <span className="text-[10px] text-muted-foreground inline-flex items-center gap-0.5">
                <CalendarIcon className="size-2.5" /> {format(new Date(`${issue.due_date}T00:00:00`), "MMM d")}
              </span>
            )}
          </div>
          {assignee && (
            <div className="mt-2 flex items-center gap-1.5">
              <Avatar className="size-5">
                {assignee.avatar_url && <AvatarImage src={assignee.avatar_url} />}
                <AvatarFallback className="text-[9px]">
                  {(assignee.full_name || assignee.email || "?").slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <span className="text-[11px] text-muted-foreground truncate">
                {assignee.full_name || assignee.email}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// --- Image upload helpers ---

async function uploadIssueImages(projectId: string, userId: string, files: FileList | File[]): Promise<string[]> {
  const arr = Array.from(files);
  const paths: string[] = [];
  for (const f of arr) {
    const ext = f.name.split(".").pop() ?? "jpg";
    const path = `${projectId}/${userId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from("issue_images").upload(path, f, {
      cacheControl: "3600",
      upsert: false,
    });
    if (error) throw error;
    paths.push(path);
  }
  return paths;
}

function ImagePreviewList({ paths, onRemove }: { paths: string[]; onRemove?: (p: string) => void }) {
  const urls = useSignedUrls(paths);
  if (paths.length === 0) return <div className="text-xs text-muted-foreground italic">No images</div>;
  return (
    <div className="grid grid-cols-3 gap-2">
      {paths.map((p) => (
        <div key={p} className="relative group aspect-square rounded border overflow-hidden bg-muted">
          {urls[p] ? (
            <img src={urls[p]} alt="" className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full animate-pulse bg-muted" />
          )}
          {onRemove && (
            <button
              type="button"
              onClick={() => onRemove(p)}
              className="absolute top-1 right-1 size-5 rounded-full bg-black/70 text-white grid place-items-center opacity-0 group-hover:opacity-100"
            >
              <X className="size-3" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

// --- Create / Edit Dialog ---

function IssueFormDialog({
  open, onOpenChange, projectId, userId, profiles, issue,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  projectId: string;
  userId: string;
  profiles: Profile[];
  issue?: Issue;
}) {
  const qc = useQueryClient();
  const isEdit = !!issue;
  const [title, setTitle] = useState(issue?.title ?? "");
  const [description, setDescription] = useState(issue?.description ?? "");
  const [severity, setSeverity] = useState<Severity>(issue?.severity ?? "Medium");
  const [status, setStatus] = useState<IssueStatus>(issue?.status ?? "Open");
  const [assigneeId, setAssigneeId] = useState<string>(issue?.assignee_id ?? "__none__");
  const [dueDate, setDueDate] = useState<Date | undefined>(issue?.due_date ? new Date(`${issue.due_date}T00:00:00`) : undefined);
  const [defectImages, setDefectImages] = useState<string[]>(issue?.defect_image_urls ?? []);
  const [resolvedImages, setResolvedImages] = useState<string[]>(issue?.resolved_image_urls ?? []);
  const [uploading, setUploading] = useState(false);

  const needsResolved = RESOLVED_STATUSES.includes(status);

  async function onPickFiles(e: React.ChangeEvent<HTMLInputElement>, kind: "defect" | "resolved") {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const paths = await uploadIssueImages(projectId, userId, files);
      if (kind === "defect") setDefectImages((p) => [...p, ...paths]);
      else setResolvedImages((p) => [...p, ...paths]);
    } catch (err: any) {
      toast.error(err?.message ?? "Upload failed");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  const save = useMutation({
    mutationFn: async () => {
      if (!title.trim()) throw new Error("Title is required");
      if (needsResolved && resolvedImages.length === 0) {
        throw new Error("Resolved (after) photos are required for this status");
      }
      const payload: any = {
        project_id: projectId,
        title: title.trim(),
        description: description.trim() || null,
        severity,
        status,
        assignee_id: assigneeId === "__none__" ? null : assigneeId,
        due_date: dueDate ? toISODate(dueDate) : null,
        defect_image_urls: defectImages,
        resolved_image_urls: resolvedImages,
      };
      if (isEdit) {
        const { error } = await supabase.from("project_issues" as any).update(payload).eq("id", issue!.id);
        if (error) throw error;
      } else {
        payload.reporter_id = userId;
        const { error } = await supabase.from("project_issues" as any).insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["issues", projectId] });
      toast.success(isEdit ? "Issue updated" : "Issue created");
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e?.message ?? "Save failed"),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit issue" : "New issue"}</DialogTitle>
          <DialogDescription>Track defects and resolution photos.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Title</label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Description</label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Severity</label>
              <Select value={severity} onValueChange={(v) => setSeverity(v as Severity)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {SEVERITIES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Status</label>
              <Select value={status} onValueChange={(v) => setStatus(v as IssueStatus)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Assignee</label>
              <Select value={assigneeId} onValueChange={setAssigneeId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">— Unassigned —</SelectItem>
                  {profiles.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.full_name || p.email}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Due date</label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className={cn("w-full justify-start text-left font-normal", !dueDate && "text-muted-foreground")}>
                    <CalendarIcon className="mr-2 size-4" />
                    {dueDate ? format(dueDate, "PPP") : <span>Pick date</span>}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={dueDate} onSelect={setDueDate} initialFocus className={cn("p-3 pointer-events-auto")} />
                </PopoverContent>
              </Popover>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Defect photos (Before)</label>
            <div className="flex items-center gap-2">
              <label className="cursor-pointer inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm hover:bg-accent">
                <Upload className="size-3.5" /> Upload
                <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => onPickFiles(e, "defect")} />
              </label>
              {uploading && <span className="text-xs text-muted-foreground">Uploading…</span>}
            </div>
            <ImagePreviewList paths={defectImages} onRemove={(p) => setDefectImages((arr) => arr.filter((x) => x !== p))} />
          </div>

          {needsResolved && (
            <div className="space-y-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
              <label className="text-sm font-medium">Resolved photos (After) — required</label>
              <div className="flex items-center gap-2">
                <label className="cursor-pointer inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm hover:bg-accent">
                  <Upload className="size-3.5" /> Upload
                  <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => onPickFiles(e, "resolved")} />
                </label>
              </div>
              <ImagePreviewList paths={resolvedImages} onRemove={(p) => setResolvedImages((arr) => arr.filter((x) => x !== p))} />
            </div>
          )}

          {isEdit && issue && (
            <div className="pt-4 border-t">
              <ProgressLogFeed
                projectId={projectId}
                logType="Issue"
                targetId={issue.id}
                label="Action Logs"
                placeholder="Log an action taken on this issue…"
              />
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending || uploading}>
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// --- Quick resolve dialog (for drag-to-resolved) ---

function ResolveIssueDialog({
  open, onOpenChange, issue, targetStatus, onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  issue: Issue;
  targetStatus: IssueStatus;
  onDone: () => void;
}) {
  const { user } = useAuth();
  const [paths, setPaths] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);

  async function onPickFiles(e: React.ChangeEvent<HTMLInputElement>) {
    if (!user) return;
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const next = await uploadIssueImages(issue.project_id, user.id, files);
      setPaths((p) => [...p, ...next]);
    } catch (err: any) {
      toast.error(err?.message ?? "Upload failed");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  const save = useMutation({
    mutationFn: async () => {
      if (paths.length === 0) throw new Error("Add at least one resolved photo");
      const merged = [...(issue.resolved_image_urls ?? []), ...paths];
      const { error } = await supabase
        .from("project_issues" as any)
        .update({ status: targetStatus, resolved_image_urls: merged })
        .eq("id", issue.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Issue resolved"); onDone(); },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Mark as {targetStatus}</DialogTitle>
          <DialogDescription>
            Upload "After" photos showing the resolution for: <strong>{issue.title}</strong>
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="cursor-pointer inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm hover:bg-accent">
            <Upload className="size-3.5" /> Upload resolved photos
            <input type="file" accept="image/*" multiple className="hidden" onChange={onPickFiles} />
          </label>
          {uploading && <span className="text-xs text-muted-foreground ml-2">Uploading…</span>}
          <ImagePreviewList paths={paths} onRemove={(p) => setPaths((arr) => arr.filter((x) => x !== p))} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending || uploading || paths.length === 0}>
            {save.isPending ? "Saving…" : `Move to ${targetStatus}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// --- View dialog: before/after comparison ---

function IssueViewDialog({
  issue, open, onOpenChange, profileById, onEdit,
}: {
  issue: Issue;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  profileById: Record<string, Profile>;
  onEdit: () => void;
}) {
  const assignee = issue.assignee_id ? profileById[issue.assignee_id] : null;
  const reporter = issue.reporter_id ? profileById[issue.reporter_id] : null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Badge className={cn(SEVERITY_STYLES[issue.severity])}>{issue.severity}</Badge>
            {issue.title}
          </DialogTitle>
          <DialogDescription>{issue.status}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {issue.description && (
            <p className="text-sm whitespace-pre-wrap text-muted-foreground">{issue.description}</p>
          )}
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div>
              <div className="text-muted-foreground">Assignee</div>
              <div>{assignee?.full_name || assignee?.email || "—"}</div>
            </div>
            <div>
              <div className="text-muted-foreground">Reporter</div>
              <div>{reporter?.full_name || reporter?.email || "—"}</div>
            </div>
            <div>
              <div className="text-muted-foreground">Due</div>
              <div>{issue.due_date ? format(new Date(`${issue.due_date}T00:00:00`), "PPP") : "—"}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <div className="text-sm font-medium mb-2">Before (Defect)</div>
              <ImagePreviewList paths={issue.defect_image_urls ?? []} />
            </div>
            <div>
              <div className="text-sm font-medium mb-2">After (Resolved)</div>
              <ImagePreviewList paths={issue.resolved_image_urls ?? []} />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          <Button onClick={onEdit}>Edit</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
