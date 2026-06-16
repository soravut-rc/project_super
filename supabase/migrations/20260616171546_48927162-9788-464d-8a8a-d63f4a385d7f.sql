CREATE TABLE public.project_labor_budget (
  project_id uuid PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,
  estimate_cost numeric NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_labor_budget TO authenticated;
GRANT ALL ON public.project_labor_budget TO service_role;
ALTER TABLE public.project_labor_budget ENABLE ROW LEVEL SECURITY;
CREATE POLICY "labor budget readable by authenticated"
  ON public.project_labor_budget FOR SELECT TO authenticated USING (true);
CREATE POLICY "labor budget writable by authenticated"
  ON public.project_labor_budget FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE TRIGGER touch_project_labor_budget
  BEFORE UPDATE ON public.project_labor_budget
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();