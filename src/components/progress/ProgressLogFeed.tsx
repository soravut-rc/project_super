import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export type ProgressLogType = "Task" | "Risk" | "Issue";

type Log = {
  id: string;
  content: string;
  log_date: string;
  created_at: string | null;
};

const COL_BY_TYPE: Record<ProgressLogType, "task_id" | "risk_id" | "issue_id"> = {
  Task: "task_id",
  Risk: "risk_id",
  Issue: "issue_id",
};

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function ProgressLogFeed({
  projectId,
  logType,
  targetId,
  label,
  placeholder,
}: {
  projectId: string;
  logType: ProgressLogType;
  targetId: string;
  label: string;
  placeholder?: string;
}) {
  const qc = useQueryClient();
  const [content, setContent] = useState("");
  const fkCol = COL_BY_TYPE[logType];

  const { data: logs = [], isLoading } = useQuery<Log[]>({
    queryKey: ["progress-logs", logType, targetId],
    enabled: !!targetId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("progress_logs")
        .select("id, content, log_date, created_at")
        .eq(fkCol, targetId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Log[];
    },
  });

  const post = useMutation({
    mutationFn: async (text: string) => {
      const payload: Record<string, any> = {
        project_id: projectId,
        log_type: logType,
        log_date: todayISO(),
        content: text.trim(),
        task_id: null,
        risk_id: null,
        issue_id: null,
      };
      payload[fkCol] = targetId;
      const { error } = await (supabase as any).from("progress_logs").insert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      setContent("");
      qc.invalidateQueries({ queryKey: ["progress-logs", logType, targetId] });
      qc.invalidateQueries({ queryKey: ["progress-logs", projectId] });
      toast.success("Posted");
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to post"),
  });

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium">{label}</h3>
        <span className="text-[11px] text-muted-foreground">{logs.length} entr{logs.length === 1 ? "y" : "ies"}</span>
      </div>
      <div className="space-y-2">
        <Textarea
          rows={2}
          placeholder={placeholder ?? "Write an update…"}
          value={content}
          onChange={(e) => setContent(e.target.value)}
        />
        <div className="flex justify-end">
          <Button
            type="button"
            size="sm"
            disabled={!content.trim() || post.isPending}
            onClick={() => post.mutate(content)}
          >
            {post.isPending ? "Posting…" : "Post"}
          </Button>
        </div>
      </div>
      <div className="max-h-60 overflow-y-auto rounded-md border bg-muted/20 divide-y">
        {isLoading ? (
          <div className="p-3 text-xs text-muted-foreground italic">Loading…</div>
        ) : logs.length === 0 ? (
          <div className="p-3 text-xs text-muted-foreground italic">No logs yet.</div>
        ) : (
          logs.map((l) => {
            const when = l.created_at ? new Date(l.created_at) : new Date(`${l.log_date}T00:00:00`);
            return (
              <div key={l.id} className="px-3 py-2">
                <div className="text-[11px] text-muted-foreground">
                  {l.log_date} · {formatDistanceToNow(when, { addSuffix: true })}
                </div>
                <div className="text-sm whitespace-pre-wrap">{l.content}</div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
