
-- =========================================
-- PROJECTS: lock down RLS
-- =========================================
DROP POLICY IF EXISTS "Privileged or involved can view projects" ON public.projects;
DROP POLICY IF EXISTS "Privileged can insert projects" ON public.projects;
DROP POLICY IF EXISTS "Privileged or owner can update projects" ON public.projects;
DROP POLICY IF EXISTS "Admins can delete projects" ON public.projects;

-- Read: Admin, Head_PM, or pm_owner
CREATE POLICY "Projects read: admin/head_pm/pm_owner"
ON public.projects
FOR SELECT
TO authenticated
USING (
  public.has_any_role(auth.uid(), ARRAY['admin'::app_role, 'head_pm'::app_role])
  OR pm_owner = auth.uid()
);

-- Insert: Admin, Head_PM, or self as pm_owner
CREATE POLICY "Projects insert: admin/head_pm/pm_owner"
ON public.projects
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_any_role(auth.uid(), ARRAY['admin'::app_role, 'head_pm'::app_role])
  OR pm_owner = auth.uid()
);

-- Update: Admin, Head_PM, or pm_owner
CREATE POLICY "Projects update: admin/head_pm/pm_owner"
ON public.projects
FOR UPDATE
TO authenticated
USING (
  public.has_any_role(auth.uid(), ARRAY['admin'::app_role, 'head_pm'::app_role])
  OR pm_owner = auth.uid()
)
WITH CHECK (
  public.has_any_role(auth.uid(), ARRAY['admin'::app_role, 'head_pm'::app_role])
  OR pm_owner = auth.uid()
);

-- Delete: Admin ONLY
CREATE POLICY "Projects delete: admin only"
ON public.projects
FOR DELETE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::app_role));


-- =========================================
-- TASKS: lock down RLS
-- =========================================
DROP POLICY IF EXISTS "Tasks readable by authenticated" ON public.tasks;
DROP POLICY IF EXISTS "PM/admin/owner can create tasks" ON public.tasks;
DROP POLICY IF EXISTS "Assignee/PM/admin can update tasks" ON public.tasks;
DROP POLICY IF EXISTS "PM/admin can delete tasks" ON public.tasks;

-- Read: anyone who can read the parent project
CREATE POLICY "Tasks read: parent project visible"
ON public.tasks
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.id = tasks.project_id
      AND (
        public.has_any_role(auth.uid(), ARRAY['admin'::app_role, 'head_pm'::app_role])
        OR p.pm_owner = auth.uid()
      )
  )
);

-- Insert: Admin OR pm_owner of parent project
CREATE POLICY "Tasks insert: admin or project pm_owner"
ON public.tasks
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.id = tasks.project_id
      AND p.pm_owner = auth.uid()
  )
);

-- Update (status/position included): pm_owner of parent project OR the task assignee
CREATE POLICY "Tasks update: project pm_owner or assignee"
ON public.tasks
FOR UPDATE
TO authenticated
USING (
  assignee = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.id = tasks.project_id
      AND p.pm_owner = auth.uid()
  )
)
WITH CHECK (
  assignee = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.id = tasks.project_id
      AND p.pm_owner = auth.uid()
  )
);

-- Delete: Admin OR pm_owner of parent project
CREATE POLICY "Tasks delete: admin or project pm_owner"
ON public.tasks
FOR DELETE
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.id = tasks.project_id
      AND p.pm_owner = auth.uid()
  )
);
