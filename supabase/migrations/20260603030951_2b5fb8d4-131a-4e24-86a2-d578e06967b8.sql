
CREATE POLICY "Issue images: authenticated read"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'issue_images');

CREATE POLICY "Issue images: authenticated insert"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'issue_images');

CREATE POLICY "Issue images: authenticated update"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'issue_images');

CREATE POLICY "Issue images: authenticated delete"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'issue_images');
