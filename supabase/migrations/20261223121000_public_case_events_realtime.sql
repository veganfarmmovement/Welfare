-- Public-safe Realtime event feed.
-- Never publish rescue_cases, case_updates, case_private or case_documents to anon.
-- The public table contains only a case UUID, an allow-listed event type and timestamp.
create table if not exists public.case_public_events (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.rescue_cases(id) on delete cascade,
  event_type text not null check (event_type in ('approved','progress','completed')),
  event_key text not null,
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists case_public_events_case_created_idx
  on public.case_public_events(case_id, created_at desc);

create unique index if not exists case_public_events_event_key_uidx
  on public.case_public_events(event_key);

alter table public.case_public_events enable row level security;

revoke all on table public.case_public_events from public, anon, authenticated;
grant select on table public.case_public_events to anon, authenticated;
grant all on table public.case_public_events to service_role;

drop policy if exists case_public_events_read_published on public.case_public_events;
drop function if exists public.vf_case_event_is_public(uuid);

-- Keep the lookup helper outside the exposed public API schema. It returns only a
-- boolean and has a locked search_path; callers cannot use PostgREST RPC to probe it.
create or replace function private.vf_case_event_is_public(p_case_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.rescue_cases rc
    where rc.id = p_case_id
      and (
        (
          rc.publication = 'published'
          and coalesce(rc.extra->>'completed','false') <> 'true'
          and lower(coalesce(rc.status,'')) not in ('closed','completed','recovered')
        )
        or (rc.publication = 'archived' and rc.extra->>'completed' = 'true')
      )
  );
$function$;

revoke all on function private.vf_case_event_is_public(uuid) from public;
grant execute on function private.vf_case_event_is_public(uuid) to anon, authenticated;

create policy case_public_events_read_published
on public.case_public_events
for select
to anon, authenticated
using (is_public = true and private.vf_case_event_is_public(case_id));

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
