-- Tasks INSERT: require admin/head_pm role, or pm_owner of project, or pm role
DROP POLICY IF EXISTS "Authenticated can create tasks" ON public.tasks;

CREATE POLICY "PM/admin/owner can create tasks"
ON public.tasks
FOR INSERT TO authenticated
WITH CHECK (
  public.has_any_role(auth.uid(), ARRAY['admin','head_pm']::app_role[])
  OR EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.id = tasks.project_id
      AND (p.pm_owner = auth.uid() OR public.has_role(auth.uid(), 'pm'))
  )
);

-- Profiles SELECT: self or admin
DROP POLICY IF EXISTS "Profiles readable by authenticated" ON public.profiles;

CREATE POLICY "Users see own profile, admins see all"
ON public.profiles
FOR SELECT TO authenticated
USING (
  auth.uid() = id
  OR public.has_role(auth.uid(), 'admin')
);

-- Grant email column SELECT so admins can read it (RLS still gates rows)
GRANT SELECT (id, full_name, avatar_url, email, created_at, updated_at)
  ON public.profiles TO authenticated;

-- user_roles: admins can read all
CREATE POLICY "Admins read all user_roles"
ON public.user_roles
FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'));
