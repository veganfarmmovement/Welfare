begin;
alter table public.rescue_cases add column if not exists project_id text;
alter table public.rescue_cases drop constraint if exists vf_project_valid;
alter table public.rescue_cases add constraint vf_project_valid check (project_id in ('animal_welfare','education','social_welfare'));
create or replace function private.vf_project_guard() returns trigger language plpgsql security invoker set search_path='' as $fn$
begin
 if TG_OP='INSERT' then
   if new.project_id is null then raise exception 'Choose Project is required'; end if;
   if new.publication is distinct from 'pending_review' then raise exception 'New appeals must await review'; end if;
 elsif new.project_id is distinct from old.project_id or new.publication is distinct from old.publication or new.status is distinct from old.status then
   if current_user <> (select pg_catalog.pg_get_userbyid(proowner) from pg_catalog.pg_proc where oid='public.vf_founder_case_review(text,uuid,jsonb)'::regprocedure) or not coalesce(public.vf_founder_gate_session_valid(current_setting('app.vf_project_review_token',true)),false) then raise exception 'Founder review required' using errcode='42501'; end if;
   if new.publication='published' and new.project_id is null then raise exception 'Classify appeal before publication'; end if;
   insert into public.audit_log(action,record_ref,detail) values ('Appeal review',new.id::text,jsonb_build_object('old_project',old.project_id,'project',new.project_id,'old_publication',old.publication,'publication',new.publication,'old_status',old.status,'status',new.status)::text);
 end if;
 return new;
end;
$fn$;
drop trigger if exists vf_project_guard on public.rescue_cases;
create trigger vf_project_guard before insert or update on public.rescue_cases for each row execute function private.vf_project_guard();
create or replace function public.vf_founder_case_review(
  p_token_hash text,
  p_case_id uuid,
  p_patch jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  updated_case public.rescue_cases;
begin
  if p_token_hash is null
     or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash), false) then
    raise exception 'Founder session expired. Sign in again.' using errcode = '42501';
  end if;

  if p_patch is null or pg_catalog.jsonb_typeof(p_patch) <> 'object' then
    raise exception 'Invalid case review patch.';
  end if;

  if p_patch ? 'project_id' and coalesce(p_patch->>'project_id','') not in ('animal_welfare','education','social_welfare') then raise exception 'Invalid project'; end if;
  if p_patch ? 'publication' and coalesce(p_patch->>'publication','') not in ('published','rejected','unpublished','archived','pending_review') then raise exception 'Invalid publication'; end if;
  perform pg_catalog.set_config('app.vf_project_review_token',p_token_hash,true);
  if exists (
    select 1
    from pg_catalog.jsonb_object_keys(p_patch) as supplied(key)
    where supplied.key <> all (array[
      'publication','publication_status','target_amount','fundraising_target',
      'status','treatment_status','extra','photo_url','review_note',
      'urgent','is_urgent','updated_at','project_id'
    ]::text[])
  ) then
    raise exception 'Case review contains an unsupported field.';
  end if;

  perform pg_catalog.set_config('app.vf_founder_case_review', 'true', true);

  update public.rescue_cases
  set project_id = case when p_patch ? 'project_id' then p_patch->>'project_id' else project_id end,
      publication = case when p_patch ? 'publication' then p_patch->>'publication' else publication end,
      publication_status = case when p_patch ? 'publication_status' then p_patch->>'publication_status' else publication_status end,
      target_amount = case when p_patch ? 'target_amount' then (p_patch->>'target_amount')::numeric else target_amount end,
      fundraising_target = case when p_patch ? 'fundraising_target' then (p_patch->>'fundraising_target')::numeric else fundraising_target end,
      status = case when p_patch ? 'status' then p_patch->>'status' else status end,
      treatment_status = case when p_patch ? 'treatment_status' then p_patch->>'treatment_status' else treatment_status end,
      extra = case when p_patch ? 'extra' then p_patch->'extra' else extra end,
      photo_url = case when p_patch ? 'photo_url' then p_patch->>'photo_url' else photo_url end,
      review_note = case when p_patch ? 'review_note' then p_patch->>'review_note' else review_note end,
      urgent = case when p_patch ? 'urgent' then (p_patch->>'urgent')::boolean else urgent end,
      is_urgent = case when p_patch ? 'is_urgent' then (p_patch->>'is_urgent')::boolean else is_urgent end,
      updated_at = now()
  where id = p_case_id
  returning * into updated_case;

  if not found then
    raise exception 'Case not found.' using errcode = 'P0002';
  end if;

  perform pg_catalog.set_config('app.vf_project_review_token','',true);
  perform pg_catalog.set_config('app.vf_founder_case_review','false',true);
  return pg_catalog.to_jsonb(updated_case);
end;
$function$;


revoke all on function public.vf_founder_case_review(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.vf_founder_case_review(text,uuid,jsonb) to service_role;
revoke all on function private.vf_project_guard() from public,anon,authenticated;
create or replace view public.vf_project_appeals with (security_barrier=true) as
select id,case_code,project_id,animal_name as title,status,target_amount
from public.rescue_cases where publication='published' and project_id is not null;
revoke all on public.vf_project_appeals from public,anon,authenticated;
grant select on public.vf_project_appeals to anon,authenticated,service_role;
commit;
