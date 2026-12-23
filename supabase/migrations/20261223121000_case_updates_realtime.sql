-- Enable Realtime delivery for public-safe case progress updates.
-- rescue_cases is already in supabase_realtime on the current project.
-- RLS on case_updates limits anon/authenticated SELECT to public_visible rows.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'case_updates'
  ) then
    alter publication supabase_realtime add table public.case_updates;
  end if;
end
$$;
