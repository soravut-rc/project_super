import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  FolderKanban,
  ListChecks,
  Sun,
  Moon,
  LogOut,
  Sparkles,
  Users,
  UserCog,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useTheme } from "@/hooks/use-theme";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const baseItems = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/projects", label: "Projects", icon: FolderKanban },
  { to: "/tasks", label: "My Tasks", icon: ListChecks },
  { to: "/resources", label: "Resources", icon: Users },
];

const STORAGE_KEY = "pm.sidebar.collapsed";

export function AppSidebar() {
  const path = useRouterState({ select: (r) => r.location.pathname });
  const { user, roles, signOut } = useAuth();
  const { theme, toggle } = useTheme();
  const items = roles.includes("admin")
    ? [...baseItems, { to: "/admin/users", label: "Users", icon: UserCog }]
    : baseItems;

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, collapsed ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [collapsed]);

  const Wrap = ({
    label,
    children,
  }: {
    label: string;
    children: React.ReactElement;
  }) =>
    collapsed ? (
      <Tooltip>
        <TooltipTrigger asChild>{children}</TooltipTrigger>
        <TooltipContent side="right">{label}</TooltipContent>
      </Tooltip>
    ) : (
      children
    );

  return (
    <TooltipProvider delayDuration={150}>
      <aside
        className={cn(
          "hidden md:flex shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground",
          "transition-[width] duration-200 ease-out",
          collapsed ? "w-14" : "w-60",
        )}
      >
        <div
          className={cn(
            "flex items-center h-14 border-b",
            collapsed ? "justify-center px-1" : "gap-2 px-4",
          )}
        >
          <div className="size-7 rounded-md bg-primary/10 text-primary grid place-items-center shrink-0">
            <Sparkles className="size-4" />
          </div>
          {!collapsed && (
            <div className="font-serif text-base flex-1 truncate">1-to-all PM</div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={cn(
              "rounded-md p-1 text-muted-foreground hover:text-foreground hover:bg-sidebar-accent/60",
              collapsed && "mt-1",
            )}
          >
            {collapsed ? (
              <ChevronRight className="size-4" />
            ) : (
              <ChevronLeft className="size-4" />
            )}
          </button>
        </div>

        <nav
          className={cn(
            "flex-1 py-3 space-y-0.5",
            collapsed ? "px-1.5" : "px-2",
          )}
        >
          {items.map((item) => {
            const active = path === item.to || path.startsWith(item.to + "/");
            return (
              <Wrap key={item.to} label={item.label}>
                <Link
                  to={item.to}
                  className={cn(
                    "flex items-center rounded-md text-sm transition-colors",
                    collapsed
                      ? "justify-center p-2"
                      : "gap-2 px-2.5 py-1.5",
                    active
                      ? "bg-sidebar-accent text-foreground font-medium"
                      : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
                  )}
                >
                  <item.icon className="size-4 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </Link>
              </Wrap>
            );
          })}
        </nav>

        <div
          className={cn("border-t space-y-2", collapsed ? "p-1.5" : "p-3")}
        >
          {!collapsed ? (
            <div className="flex items-center gap-2 text-xs">
              <div className="size-7 rounded-full bg-accent text-accent-foreground grid place-items-center font-medium shrink-0">
                {(user?.email ?? "?").slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-foreground font-medium">
                  {user?.email}
                </div>
                <div className="truncate text-muted-foreground capitalize">
                  {roles[0]?.replace("_", " ") ?? "member"}
                </div>
              </div>
            </div>
          ) : (
            <Wrap label={user?.email ?? "Account"}>
              <div className="mx-auto size-7 rounded-full bg-accent text-accent-foreground grid place-items-center font-medium text-xs">
                {(user?.email ?? "?").slice(0, 1).toUpperCase()}
              </div>
            </Wrap>
          )}
          <div className={cn("flex gap-1", collapsed && "flex-col")}>
            <Wrap label={theme === "light" ? "Dark mode" : "Light mode"}>
              <button
                onClick={toggle}
                className={cn(
                  "inline-flex items-center justify-center gap-1.5 rounded-md border bg-surface text-xs hover:bg-accent",
                  collapsed ? "p-2 w-full" : "flex-1 px-2 py-1.5",
                )}
              >
                {theme === "light" ? (
                  <Moon className="size-3.5" />
                ) : (
                  <Sun className="size-3.5" />
                )}
                {!collapsed && (theme === "light" ? "Dark" : "Light")}
              </button>
            </Wrap>
            <Wrap label="Sign out">
              <button
                onClick={signOut}
                className={cn(
                  "inline-flex items-center justify-center rounded-md border bg-surface text-xs hover:bg-accent",
                  collapsed ? "p-2 w-full" : "px-2 py-1.5",
                )}
              >
                <LogOut className="size-3.5" />
              </button>
            </Wrap>
          </div>
        </div>
      </aside>
    </TooltipProvider>
  );
}
