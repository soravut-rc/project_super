import { Link, useRouterState } from "@tanstack/react-router";
import { LayoutDashboard, FolderKanban, ListChecks, Sun, Moon, LogOut, Sparkles, Users } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useTheme } from "@/hooks/use-theme";

const baseItems = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/projects", label: "Projects", icon: FolderKanban },
  { to: "/tasks", label: "My Tasks", icon: ListChecks },
];

export function AppSidebar() {
  const path = useRouterState({ select: (r) => r.location.pathname });
  const { user, roles, signOut } = useAuth();
  const { theme, toggle } = useTheme();
  const items = roles.includes("admin")
    ? [...baseItems, { to: "/admin/users", label: "Users", icon: Users }]
    : baseItems;

  return (
    <aside className="hidden md:flex w-60 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground">
      <div className="flex items-center gap-2 px-4 h-14 border-b">
        <div className="size-7 rounded-md bg-primary/10 text-primary grid place-items-center">
          <Sparkles className="size-4" />
        </div>
        <div className="font-serif text-base">Atelier PM</div>
      </div>

      <nav className="flex-1 px-2 py-3 space-y-0.5">
        {items.map((item) => {
          const active = path === item.to || path.startsWith(item.to + "/");
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm transition-colors ${
                active
                  ? "bg-sidebar-accent text-foreground font-medium"
                  : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground"
              }`}
            >
              <item.icon className="size-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t p-3 space-y-2">
        <div className="flex items-center gap-2 text-xs">
          <div className="size-7 rounded-full bg-accent text-accent-foreground grid place-items-center font-medium">
            {(user?.email ?? "?").slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-foreground font-medium">{user?.email}</div>
            <div className="truncate text-muted-foreground capitalize">
              {roles[0]?.replace("_", " ") ?? "member"}
            </div>
          </div>
        </div>
        <div className="flex gap-1">
          <button
            onClick={toggle}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md border bg-surface px-2 py-1.5 text-xs hover:bg-accent"
          >
            {theme === "light" ? <Moon className="size-3.5" /> : <Sun className="size-3.5" />}
            {theme === "light" ? "Dark" : "Light"}
          </button>
          <button
            onClick={signOut}
            className="inline-flex items-center justify-center rounded-md border bg-surface px-2 py-1.5 text-xs hover:bg-accent"
          >
            <LogOut className="size-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
}
