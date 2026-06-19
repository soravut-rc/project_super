import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Paperclip, X, Image as ImageIcon, Edit2 } from "lucide-react";

export type ProgressLogType = "Task" | "Risk" | "Issue";

type Log = {
  id: string;
  content: string;
  log_date: string;
  created_at: string | null;
  image_urls: string[] | null;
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
  const [logDate, setLogDate] = useState(todayISO());
  const [files, setFiles] = useState<File[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");
  const [editLogDate, setEditLogDate] = useState("");
  const [editFiles, setEditFiles] = useState<File[]>([]);
  const [isEditingUploading, setIsEditingUploading] = useState(false);
  const fkCol = COL_BY_TYPE[logType];

  const { data: logs = [], isLoading } = useQuery<Log[]>({
    queryKey: ["progress-logs", logType, targetId],
    enabled: !!targetId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("progress_logs")
        .select("id, content, log_date, created_at, image_urls")
        .eq(fkCol, targetId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Log[];
    },
  });

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      setFiles((prev) => [...prev, ...Array.from(e.target.files!)]);
    }
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const post = useMutation({
    mutationFn: async () => {
      let uploadedUrls: string[] = [];
      
      // Upload files first
      if (files.length > 0) {
        for (const file of files) {
          const fileExt = file.name.split('.').pop();
          const fileName = `${Math.random().toString(36).substring(2)}.${fileExt}`;
          const filePath = `${projectId}/${fileName}`;
          
          const { error: uploadError } = await supabase.storage
            .from("project_attachments")
            .upload(filePath, file);
            
          if (uploadError) throw uploadError;
          
          const { data: { publicUrl } } = supabase.storage
            .from("project_attachments")
            .getPublicUrl(filePath);
            
          uploadedUrls.push(publicUrl);
        }
      }

      const payload: Record<string, any> = {
        project_id: projectId,
        log_type: logType,
        log_date: logDate,
        content: content.trim(),
        task_id: null,
        risk_id: null,
        issue_id: null,
        image_urls: uploadedUrls.length > 0 ? uploadedUrls : null,
      };
      payload[fkCol] = targetId;
      const { error } = await supabase.from("progress_logs").insert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      setContent("");
      setFiles([]);
      qc.invalidateQueries({ queryKey: ["progress-logs", logType, targetId] });
      qc.invalidateQueries({ queryKey: ["progress-logs", projectId] });
      toast.success("Posted");
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to post"),
  });

  const updateLog = useMutation({
    mutationFn: async ({ id, existingUrls }: { id: string; existingUrls: string[] | null }) => {
      setIsEditingUploading(true);
      let uploadedUrls: string[] = [];
      
      try {
        if (editFiles.length > 0) {
          for (const file of editFiles) {
            const fileExt = file.name.split('.').pop();
            const fileName = `${Math.random().toString(36).substring(2)}.${fileExt}`;
            const filePath = `${projectId}/${fileName}`;
            
            const { error: uploadError } = await supabase.storage
              .from("project_attachments")
              .upload(filePath, file);
              
            if (uploadError) throw uploadError;
            
            const { data: { publicUrl } } = supabase.storage
              .from("project_attachments")
              .getPublicUrl(filePath);
              
            uploadedUrls.push(publicUrl);
          }
        }

        const finalUrls = [...(existingUrls || []), ...uploadedUrls];

        const { error } = await supabase
          .from("progress_logs")
          .update({
            content: editContent.trim(),
            log_date: editLogDate,
            image_urls: finalUrls.length > 0 ? finalUrls : null,
          })
          .eq("id", id);
          
        if (error) throw error;
      } finally {
        setIsEditingUploading(false);
      }
    },
    onSuccess: () => {
      setEditingId(null);
      setEditFiles([]);
      qc.invalidateQueries({ queryKey: ["progress-logs", logType, targetId] });
      qc.invalidateQueries({ queryKey: ["progress-logs", projectId] });
      toast.success("Updated");
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to update"),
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
        
        {files.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-2">
            {files.map((file, idx) => (
              <div key={idx} className="relative group rounded bg-muted flex items-center justify-center p-1 border">
                <ImageIcon className="h-6 w-6 text-muted-foreground opacity-50" />
                <button
                  type="button"
                  onClick={() => removeFile(idx)}
                  className="absolute -top-2 -right-2 bg-destructive text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between mt-2">
          <div className="flex items-center gap-2">
            <Input 
              type="date" 
              value={logDate}
              onChange={(e) => setLogDate(e.target.value)}
              className="h-8 text-xs w-auto"
            />
            <div className="relative">
              <Input
                type="file"
                multiple
                accept="image/*,application/pdf"
                className="absolute inset-0 opacity-0 cursor-pointer w-full"
                onChange={handleFileSelect}
                title="Attach evidence"
              />
              <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 px-2">
                <Paperclip className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Attach</span>
              </Button>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={!content.trim() || post.isPending}
            onClick={() => post.mutate()}
            className="h-8"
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
            
            if (editingId === l.id) {
              return (
                <div key={l.id} className="px-3 py-3 bg-card border-b last:border-b-0 space-y-2">
                  <Textarea
                    rows={2}
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                  />
                  {editFiles.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {editFiles.map((file, idx) => (
                        <div key={idx} className="relative group rounded bg-muted flex items-center justify-center p-1 border">
                          <ImageIcon className="h-6 w-6 text-muted-foreground opacity-50" />
                          <button
                            type="button"
                            onClick={() => setEditFiles(prev => prev.filter((_, i) => i !== idx))}
                            className="absolute -top-2 -right-2 bg-destructive text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Input 
                        type="date" 
                        value={editLogDate}
                        onChange={(e) => setEditLogDate(e.target.value)}
                        className="h-8 text-xs w-auto"
                      />
                      <div className="relative">
                        <Input
                          type="file"
                          multiple
                          accept="image/*,application/pdf"
                          className="absolute inset-0 opacity-0 cursor-pointer w-full"
                          onChange={(e) => {
                            if (e.target.files) {
                              setEditFiles(prev => [...prev, ...Array.from(e.target.files!)]);
                            }
                          }}
                          title="Attach evidence"
                        />
                        <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 px-2">
                          <Paperclip className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Attach more</span>
                        </Button>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="ghost" size="sm" className="h-8" onClick={() => {
                        setEditingId(null);
                        setEditFiles([]);
                      }}>
                        Cancel
                      </Button>
                      <Button size="sm" className="h-8" disabled={!editContent.trim() || isEditingUploading} onClick={() => updateLog.mutate({ id: l.id, existingUrls: l.image_urls })}>
                        {isEditingUploading ? "Saving..." : "Save"}
                      </Button>
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div key={l.id} className="px-3 py-2 group relative">
                <div className="flex justify-between items-start">
                  <div className="text-[11px] text-muted-foreground">
                    {l.log_date} · {formatDistanceToNow(when, { addSuffix: true })}
                  </div>
                  <Button 
                    variant="ghost" 
                    size="icon" 
                    className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={() => {
                      setEditingId(l.id);
                      setEditContent(l.content);
                      setEditLogDate(l.log_date);
                      setEditFiles([]);
                    }}
                  >
                    <Edit2 className="h-3.5 w-3.5 text-muted-foreground" />
                  </Button>
                </div>
                <div className="text-sm whitespace-pre-wrap mt-1 pr-6">{l.content}</div>
                {l.image_urls && l.image_urls.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {l.image_urls.map((url, idx) => (
                      <a key={idx} href={url} target="_blank" rel="noreferrer" className="block border rounded overflow-hidden">
                        {url.match(/\.(jpeg|jpg|gif|png)$/) != null ? (
                          <img src={url} alt="Attachment" className="h-16 w-16 object-cover hover:opacity-80 transition-opacity" />
                        ) : (
                          <div className="h-16 w-16 bg-muted flex items-center justify-center hover:bg-muted/80 transition-colors">
                            <Paperclip className="h-6 w-6 text-muted-foreground" />
                          </div>
                        )}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
