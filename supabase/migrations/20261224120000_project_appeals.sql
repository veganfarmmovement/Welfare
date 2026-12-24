begin;
alter table public.rescue_cases add column if not exists project_id text;
alter table public.rescue_cases add constraint vf_project_valid check (project_id in ('animal_welfare','education','social_welfare'));
create or replace function private.vf_project_guard() returns trigger language plpgsql set search_path='' as $fn$
begin
 if TG_OP='INSERT' then
   if new.project_id is null then raise exception 'Choose Project is required'; end if;
   if new.publication <> 'pending_review' then raise exception 'New appeals must await review'; end if;
 elsif new.project_id is distinct from old.project_id or new.publication is distinct from old.publication then
   if current_user not in ('postgres','service_role','supabase_admin') then raise exception 'Founder review required' using errcode='42501'; end if;
   if new.publication='published' and new.project_id is null then raise exception 'Classify appeal before publication'; end if;
   insert into public.audit_log(action,record_ref,detail) values ('Appeal classification/publication',new.id::text, jsonb_build_object('old_project',old.project_id,'project',new.project_id,'old_status',old.publication,'status',new.publication)::text);
 end if;
 return new;
end;
$fn$;
create trigger vf_project_guard before insert or update on public.rescue_cases for each row execute function private.vf_project_guard();
create or replace view public.vf_project_appeals as
select id,case_code,project_id,animal_name as title,status,target_amount
from public.rescue_cases where publication='published' and project_id is not null;
revoke all on public.vf_project_appeals from public,anon,authenticated;
grant select on public.vf_project_appeals to anon,authenticated,service_role;
commit;
