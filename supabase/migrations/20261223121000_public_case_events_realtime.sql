-- Public-safe Realtime event feed.
-- Never publish rescue_cases, case_updates, case_private or case_documents to anon.
-- The public table contains only a case UUID, an allow-listed event type and timestamp.
create table if not exists public.case_public_events (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.rescue_cases(id) on delete cascade,
  event_type text not null check (event_type in ('approved','progress','completed')),
  created_at timestamptz not null default now()
);

create index if not exists case_public_events_case_created_idx
  on public.case_public_events(case_id, created_at desc);

alter table public.case_public_events enable row level security;

revoke all on table public.case_public_events from anon, authenticated;
grant select on table public.case_public_events to anon, authenticated;

drop policy if exists case_public_events_read_published on public.case_public_events;
create policy case_public_events_read_published
on public.case_public_events
for select
to anon, authenticated
using (
  exists (
    select 1
    from public.rescue_cases rc
    where rc.id = case_public_events.case_id
      and (
        rc.publication = 'published'
        or (rc.publication = 'archived' and rc.extra->>'completed' = 'true')
      )
  )
);

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'case_public_events'
  ) then
    alter publication supabase_realtime add table public.case_public_events;
  end if;
end
$$;
