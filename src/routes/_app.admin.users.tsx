import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { X } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { ALL_ROLES, ROLE, RoleBadge, type Role } from "@/lib/status";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/data-table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_app/admin/users")({
  head: () => ({ meta: [{ title: "Users & Roles — Atelier PM" }] }),
  component: AdminUsersPage,
});

type UserRow = {
  id: string;
  full_name: string | null;
  email: string | null;
  created_at: string;
  roles: Role[];
};

function AdminUsersPage() {
  const { roles, loading, user } = useAuth();
  const qc = useQueryClient();
  const isAdmin = roles.includes("admin");
  const [pendingRevoke, setPendingRevoke] = useState<
    { userId: string; userLabel: string; role: Role } | null
  >(null);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-users"],
    enabled: isAdmin,
    queryFn: async (): Promise<UserRow[]> => {
      const [{ data: profiles, error: pe }, { data: ur, error: re }] =
        await Promise.all([
          supabase
            .from("profiles")
            .select("id, full_name, email, created_at")
            .order("created_at"),
          supabase.from("user_roles").select("user_id, role"),
        ]);
      if (pe) throw pe;
      if (re) throw re;
      return (profiles ?? []).map((p) => ({
        ...p,
        roles: (ur ?? [])
          .filter((r) => r.user_id === p.id)
          .map((r) => String(r.role).toLowerCase() as Role),
      }));
    },
  });

  const adminCount = useMemo(
    () => (data ?? []).filter((u) => u.roles.includes("admin")).length,
    [data],
  );

  const assign = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: Role }) => {
      const { error } = await supabase
        .from("user_roles")
        .insert({ user_id: userId, role });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success("Role assigned");
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to assign role"),
  });

  const revoke = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: Role }) => {
      const { error } = await supabase
        .from("user_roles")
        .delete()
        .eq("user_id", userId)
        .eq("role", role);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success("Role revoked");
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to revoke role"),
  });

  const columns = useMemo<ColumnDef<UserRow>[]>(
    () => [
      {
        accessorKey: "full_name",
        header: "User",
        sortingFn: (a, b) =>
          (a.original.full_name ?? a.original.email ?? "").localeCompare(
            b.original.full_name ?? b.original.email ?? "",
          ),
        cell: ({ row }) => {
          const u = row.original;
          return (
            <div className="flex items-center gap-2.5">
              <div className="size-8 rounded-full bg-accent text-accent-foreground grid place-items-center font-medium text-xs">
                {(u.full_name ?? u.email ?? "?").slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="font-medium truncate">{u.full_name ?? "—"}</div>
                <div className="text-xs text-muted-foreground truncate">
                  {u.email}
                </div>
              </div>
            </div>
          );
        },
      },
      {
        id: "roles",
        header: "Roles",
        enableSorting: false,
        cell: ({ row }) => {
          const u = row.original;
          if (u.roles.length === 0)
            return <span className="text-xs text-muted-foreground">None</span>;
          return (
            <div className="flex flex-wrap gap-1.5">
              {u.roles.map((r) => {
                const lastAdminLock = r === "admin" && adminCount <= 1;
                return (
                  <RoleBadge key={r} role={r}>
                    <button
                      type="button"
                      disabled={lastAdminLock || revoke.isPending}
                      onClick={() =>
                        setPendingRevoke({
                          userId: u.id,
                          userLabel: u.full_name ?? u.email ?? "this user",
                          role: r,
                        })
                      }
                      title={
                        lastAdminLock
                          ? "Cannot remove the last admin"
                          : "Revoke role"
                      }
                      className="opacity-70 hover:opacity-100 disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <X className="size-3" />
                    </button>
                  </RoleBadge>
                );
              })}
            </div>
          );
        },
      },
      {
        id: "assign",
        header: "Assign role",
        enableSorting: false,
        cell: ({ row }) => {
          const u = row.original;
          const available = ALL_ROLES.filter((r) => !u.roles.includes(r));
          return (
            <RoleAssigner
              available={available}
              disabled={assign.isPending}
              onAssign={(role) => assign.mutate({ userId: u.id, role })}
            />
          );
        },
      },
    ],
    [adminCount, assign, revoke.isPending],
  );

  if (loading) return null;
  if (!isAdmin) return <Navigate to="/dashboard" />;

  return (
    <div className="max-w-6xl mx-auto px-6 py-10">
      <p className="text-xs text-muted-foreground">Administration</p>
      <h1 className="font-serif text-3xl mt-1">Users &amp; Roles</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Manage who can do what across the workspace. Changes apply immediately.
      </p>

      <div className="mt-8">
        <DataTable
          columns={columns}
          data={data ?? []}
          isLoading={isLoading}
          emptyMessage="No users yet."
        />
      </div>

      <AlertDialog
        open={!!pendingRevoke}
        onOpenChange={(o) => !o && setPendingRevoke(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke role?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingRevoke?.role === "admin" && pendingRevoke?.userId === user?.id
                ? "You are about to remove your own admin role. You will lose access to this page."
                : pendingRevoke
                  ? `Remove ${ROLE[pendingRevoke.role].label} from ${pendingRevoke.userLabel}?`
                  : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingRevoke) {
                  revoke.mutate({
                    userId: pendingRevoke.userId,
                    role: pendingRevoke.role,
                  });
                  setPendingRevoke(null);
                }
              }}
            >
              Revoke
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function RoleAssigner({
  available,
  disabled,
  onAssign,
}: {
  available: readonly Role[];
  disabled: boolean;
  onAssign: (role: Role) => void;
}) {
  const [value, setValue] = useState<string>("");

  if (available.length === 0) {
    return <span className="text-xs text-muted-foreground">All roles assigned</span>;
  }

  return (
    <div className="flex items-center gap-2">
      <Select value={value} onValueChange={setValue} disabled={disabled}>
        <SelectTrigger className="h-8 flex-1 text-xs">
          <SelectValue placeholder="Select role…" />
        </SelectTrigger>
        <SelectContent>
          {available.map((r) => (
            <SelectItem key={r} value={r}>
              {ROLE[r].label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        type="button"
        size="sm"
        disabled={!value || disabled}
        onClick={() => {
          onAssign(value as Role);
          setValue("");
        }}
      >
        Add
      </Button>
    </div>
  );
}
