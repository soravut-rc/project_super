import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Plus, ChevronLeft, ChevronRight, FolderDot } from "lucide-react";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/lib/status";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

export const Route = createFileRoute("/_app/projects")({
  component: ProjectsLayout,
});

function ProjectsLayout() {
  const { roles } = useAuth();
  const canCreate = roles.includes("admin") || roles.includes("head_pm");
  const path = useRouterState({ select: (r) => r.location.pathname });
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  const { data: projects = [], isLoading } = useQuery({
    queryKey: ["projects-sidebar"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("projects")
        .select("id, name, code, status")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <div className="flex h-full min-h-screen bg-background">
      {/* Secondary Sidebar */}
      <div 
        className={`shrink-0 border-r bg-surface flex flex-col h-screen sticky top-0 overflow-hidden transition-all duration-300 ease-in-out ${
          isSidebarOpen ? "w-72" : "w-16"
        }`}
      >
        <div className={`flex items-center justify-between px-4 py-4 border-b shrink-0 bg-background/50 backdrop-blur-sm z-10 ${!isSidebarOpen ? "flex-col gap-4 px-2" : ""}`}>
          <div className={`flex items-center justify-between w-full ${!isSidebarOpen && "justify-center"}`}>
            {isSidebarOpen && (
              <div>
                <h2 className="font-serif text-lg">PROJECTS</h2>
                <p className="text-[11px] text-muted-foreground uppercase tracking-wider">{projects.length} portfolios</p>
              </div>
            )}
            {!isSidebarOpen && <FolderDot className="size-5 text-muted-foreground" />}
            <Button
              size="icon"
              variant="ghost"
              className="size-6 text-muted-foreground"
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            >
              {isSidebarOpen ? <ChevronLeft className="size-4" /> : <ChevronRight className="size-4" />}
            </Button>
          </div>
          {isSidebarOpen && canCreate && (
            <div className="mt-2 w-full">
              <Button size="sm" variant="outline" className="w-full justify-start text-xs text-muted-foreground" asChild>
                <Link to="/projects">
                  <Plus className="size-3.5 mr-2" /> New Project
                </Link>
              </Button>
            </div>
          )}
        </div>
        
        <div className={`flex-1 overflow-y-auto space-y-1 ${isSidebarOpen ? "p-3" : "p-2"}`}>
          {isLoading ? (
            <div className="text-xs text-muted-foreground italic px-2">...</div>
          ) : projects.length === 0 ? (
            <div className="text-xs text-muted-foreground italic px-2">-</div>
          ) : (
            <TooltipProvider>
              {projects.map((p) => {
                const isActive = path === `/projects/${p.id}`;
                
                if (!isSidebarOpen) {
                  return (
                    <Tooltip key={p.id} delayDuration={0}>
                      <TooltipTrigger asChild>
                        <Link
                          to="/projects/$id"
                          params={{ id: p.id }}
                          className={`flex items-center justify-center size-10 mx-auto rounded-lg transition-all ${
                            isActive 
                              ? "bg-primary text-primary-foreground shadow-md" 
                              : "hover:bg-muted/80 text-foreground"
                          }`}
                        >
                          <span className="text-sm font-semibold uppercase">{p.name.substring(0, 2)}</span>
                        </Link>
                      </TooltipTrigger>
                      <TooltipContent side="right" className="font-medium">
                        {p.name}
                      </TooltipContent>
                    </Tooltip>
                  );
                }

                return (
                  <Link
                    key={p.id}
                    to="/projects/$id"
                    params={{ id: p.id }}
                    className={`flex flex-col gap-1.5 px-3 py-2.5 rounded-lg transition-all ${
                      isActive 
                        ? "bg-primary text-primary-foreground shadow-md" 
                        : "hover:bg-muted/80 text-foreground"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium truncate">{p.name}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {p.code && (
                        <span className={`text-[10px] font-mono truncate max-w-[80px] ${isActive ? 'text-primary-foreground/70' : 'text-muted-foreground'}`}>
                          {p.code}
                        </span>
                      )}
                      <StatusBadge status={p.status as any} />
                    </div>
                  </Link>
                );
              })}
            </TooltipProvider>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen overflow-x-hidden bg-background">
        <Outlet />
      </div>
    </div>
  );
}
