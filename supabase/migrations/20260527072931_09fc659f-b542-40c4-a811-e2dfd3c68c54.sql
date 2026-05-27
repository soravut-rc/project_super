
-- 1) Restrict profiles email exposure: revoke column-level SELECT on email
REVOKE SELECT ON public.profiles FROM authenticated;
GRANT SELECT (id, full_name, avatar_url, created_at, updated_at) ON public.profiles TO authenticated;
GRANT SELECT ON public.profiles TO service_role;

-- 2) Tighten projects SELECT - only admin/head_pm/pm/pm_owner or task assignees
DROP POLICY IF EXISTS "Projects readable by authenticated" ON public.projects;

CREATE POLICY "Privileged or involved can view projects"
ON public.projects FOR SELECT TO authenticated
USING (
  has_any_role(auth.uid(), ARRAY['admin'::app_role, 'head_pm'::app_role, 'pm'::app_role])
  OR pm_owner = auth.uid()
  OR created_by = auth.uid()
  OR EXISTS (SELECT 1 FROM public.tasks t WHERE t.project_id = projects.id AND t.assignee = auth.uid())
);

-- 3) Explicit admin-only write policies on user_roles to prevent privilege escalation
CREATE POLICY "Admins manage user_roles insert"
ON public.user_roles FOR INSERT TO authenticated
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins manage user_roles update"
ON public.user_roles FOR UPDATE TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins manage user_roles delete"
ON public.user_roles FOR DELETE TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role));
