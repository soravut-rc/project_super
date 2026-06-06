
-- project_issues
DROP POLICY IF EXISTS "View issues" ON public.project_issues;
DROP POLICY IF EXISTS "Manage issues" ON public.project_issues;
CREATE POLICY "Issues read: project access" ON public.project_issues FOR SELECT TO authenticated
  USING (
    public.has_any_role(auth.uid(), ARRAY['admin'::app_role,'head_pm'::app_role])
    OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_issues.project_id AND p.pm_owner = auth.uid())
  );
CREATE POLICY "Issues manage: admin/pm_owner" ON public.project_issues FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(),'admin'::app_role)
    OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_issues.project_id AND p.pm_owner = auth.uid())
  )
  WITH CHECK (
    public.has_role(auth.uid(),'admin'::app_role)
    OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_issues.project_id AND p.pm_owner = auth.uid())
  );

-- project_risks
DROP POLICY IF EXISTS "Enable read for all" ON public.project_risks;
DROP POLICY IF EXISTS "Enable all for admins/pms" ON public.project_risks;
CREATE POLICY "Risks read: project access" ON public.project_risks FOR SELECT TO authenticated
  USING (
    public.has_any_role(auth.uid(), ARRAY['admin'::app_role,'head_pm'::app_role])
    OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_risks.project_id AND p.pm_owner = auth.uid())
  );
CREATE POLICY "Risks manage: admin/pm_owner" ON public.project_risks FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(),'admin'::app_role)
    OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_risks.project_id AND p.pm_owner = auth.uid())
  )
  WITH CHECK (
    public.has_role(auth.uid(),'admin'::app_role)
    OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_risks.project_id AND p.pm_owner = auth.uid())
  );

-- project_costs (fix broken SELECT policy)
DROP POLICY IF EXISTS "Users can view costs of their projects" ON public.project_costs;
DROP POLICY IF EXISTS "Admin and PM can manage cost items" ON public.project_costs;
CREATE POLICY "Costs read: project access" ON public.project_costs FOR SELECT TO authenticated
  USING (
    public.has_any_role(auth.uid(), ARRAY['admin'::app_role,'head_pm'::app_role])
    OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_costs.project_id AND p.pm_owner = auth.uid())
  );
CREATE POLICY "Costs manage: admin/pm_owner" ON public.project_costs FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(),'admin'::app_role)
    OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_costs.project_id AND p.pm_owner = auth.uid())
  )
  WITH CHECK (
    public.has_role(auth.uid(),'admin'::app_role)
    OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_costs.project_id AND p.pm_owner = auth.uid())
  );

-- subtasks: drop overly broad legacy policies (scoped ones already exist)
DROP POLICY IF EXISTS "Admins have full access to subtasks" ON public.subtasks;
DROP POLICY IF EXISTS "Users can access subtasks of their allowed tasks" ON public.subtasks;

-- task_dependencies
DROP POLICY IF EXISTS "Users can manage dependencies of their tasks" ON public.task_dependencies;
CREATE POLICY "Task deps read: project access" ON public.task_dependencies FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tasks t
      JOIN public.projects p ON p.id = t.project_id
      WHERE t.id = task_dependencies.task_id
        AND (public.has_any_role(auth.uid(), ARRAY['admin'::app_role,'head_pm'::app_role]) OR p.pm_owner = auth.uid())
    )
  );
CREATE POLICY "Task deps manage: admin/pm_owner" ON public.task_dependencies FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(),'admin'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.tasks t
      JOIN public.projects p ON p.id = t.project_id
      WHERE t.id = task_dependencies.task_id AND p.pm_owner = auth.uid()
    )
  )
  WITH CHECK (
    public.has_role(auth.uid(),'admin'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.tasks t
      JOIN public.projects p ON p.id = t.project_id
      WHERE t.id = task_dependencies.task_id AND p.pm_owner = auth.uid()
    )
  );

-- user_roles: drop public-readable policies
DROP POLICY IF EXISTS "Enable read for all" ON public.user_roles;
DROP POLICY IF EXISTS "Users can read their own roles" ON public.user_roles;

-- Recreate views with security_invoker so they respect caller's RLS
DROP VIEW IF EXISTS public.project_summary_view;
CREATE VIEW public.project_summary_view WITH (security_invoker=on) AS
SELECT id AS project_id,
       name AS project_name,
       status AS project_status,
       (SELECT count(*) FROM public.tasks WHERE tasks.project_id = p.id) AS total_tasks,
       (SELECT count(*) FROM public.tasks WHERE tasks.project_id = p.id AND (tasks.status)::text ~~* '%complete%') AS completed_tasks,
       (SELECT COALESCE(sum(estimate_cost),0) FROM public.project_costs WHERE project_costs.project_id = p.id) AS total_budget,
       (SELECT COALESCE(sum(actual_cost),0) FROM public.project_costs WHERE project_costs.project_id = p.id) AS total_spent,
       (SELECT COALESCE(sum(estimate_cost),0) - COALESCE(sum(actual_cost),0) FROM public.project_costs WHERE project_costs.project_id = p.id) AS cost_variance,
       (SELECT COALESCE(sum(actual_cost),0) FROM public.project_costs WHERE project_costs.project_id = p.id AND is_unplanned = true) AS total_unplanned_spent
FROM public.projects p;
GRANT SELECT ON public.project_summary_view TO authenticated;

DROP VIEW IF EXISTS public.risk_heatmap_data;
CREATE VIEW public.risk_heatmap_data WITH (security_invoker=on) AS
SELECT project_id, probability, impact, (probability * impact) AS score, count(id) AS total_risks
FROM public.project_risks
WHERE status = 'Open'
GROUP BY project_id, probability, impact;
GRANT SELECT ON public.risk_heatmap_data TO authenticated;
