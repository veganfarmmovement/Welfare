\set ON_ERROR_STOP on
begin;
create table public.rescue_cases(id uuid primary key,case_code text,animal_name text,publication text,publication_status text,target_amount numeric,fundraising_target numeric,status text,treatment_status text,extra jsonb,photo_url text,review_note text,urgent boolean,is_urgent boolean,updated_at timestamptz);
create table public.audit_log(action text,record_ref text,detail text);
create function private.is_founder() returns boolean language sql as 'select false';
insert into public.rescue_cases(id,case_code,animal_name,publication,status) values ('00000000-0000-0000-0000-000000000001','H','Historical','published','Completed');
\ir ../supabase/migrations/20261210135500_founder_case_review_rpc.sql
\ir ../supabase/migrations/20261224120000_project_appeals.sql
\ir ../supabase/migrations/20261224120000_project_appeals.sql
grant select,update,insert on public.rescue_cases to authenticated,service_role;
insert into public.vf_admin_pin(id,pin_hash) values(true,extensions.crypt('synthetic-founder-test',extensions.gen_salt('bf'))) on conflict(id) do update set pin_hash=excluded.pin_hash;
select public.vf_founder_gate_verify('synthetic-founder-test',repeat('a',64),repeat('b',64));
insert into public.rescue_cases(id,case_code,animal_name,publication,status,project_id) values ('00000000-0000-0000-0000-000000000002','E','Synthetic education','pending_review','Pending review','education');
set role authenticated;
select set_config('app.vf_project_review_token',repeat('a',64),true);
do $$ begin
 begin update public.rescue_cases set publication='published' where case_code='E'; raise exception 'Forged authorization succeeded'; exception when insufficient_privilege then null; end;
 if exists(select 1 from public.vf_project_appeals) then raise exception 'Private or unclassified record exposed'; end if;
end $$;
reset role;
set role service_role;
do $$ begin
 begin perform public.vf_founder_case_review(repeat('c',64),'00000000-0000-0000-0000-000000000002','{"publication":"published"}'); raise exception 'Invalid session accepted'; exception when insufficient_privilege then null; end;
end $$;
select public.vf_founder_case_review(repeat('a',64),'00000000-0000-0000-0000-000000000002','{"publication":"published"}');
reset role;
set role anon;
do $$ begin if (select count(*) from public.vf_project_appeals where project_id='education')<>1 then raise exception 'Publication failed'; end if; end $$;
reset role;
select public.vf_founder_case_review(repeat('a',64),'00000000-0000-0000-0000-000000000002','{"project_id":"social_welfare","status":"Completed"}');
do $$ begin if (select count(*) from public.vf_project_appeals where project_id='social_welfare' and status='Completed')<>1 then raise exception 'Reassignment failed'; end if; if (select count(*) from public.audit_log)<>2 then raise exception 'Audit missing'; end if; end $$;
select public.vf_founder_case_review(repeat('a',64),'00000000-0000-0000-0000-000000000002','{"publication":"unpublished"}');
do $$ begin if exists(select 1 from public.vf_project_appeals) then raise exception 'Unpublished exposed'; end if; end $$;

-- Exercise the actual role grants and transaction rollback.
set role anon;
do $$ begin
 if has_function_privilege(current_user,'public.vf_founder_case_review(text,uuid,jsonb)','EXECUTE') then raise exception 'Anon RPC grant'; end if;
 if has_table_privilege(current_user,'public.rescue_cases','SELECT') then raise exception 'Anon base table grant'; end if;
 if exists(select 1 from public.vf_project_appeals) then raise exception 'Hidden record visible'; end if;
end $$;
reset role;
set role authenticated;
do $$ begin
 if has_function_privilege(current_user,'public.vf_founder_case_review(text,uuid,jsonb)','EXECUTE') then raise exception 'Authenticated RPC grant'; end if;
 begin perform public.vf_founder_case_review(repeat('a',64),'00000000-0000-0000-0000-000000000002','{"publication":"published"}'); raise exception 'Unauthorized RPC accepted'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set role service_role;
select set_config('app.vf_project_review_token',repeat('a',64),false);
do $$ begin
 begin update public.rescue_cases set project_id='education' where case_code='E'; raise exception 'Direct service reassignment accepted'; exception when insufficient_privilege then null; end;
end $$;
select public.vf_founder_case_review(repeat('a',64),'00000000-0000-0000-0000-000000000002','{"publication":"rejected"}');
reset role;
set role anon;
do $$ begin if exists(select 1 from public.vf_project_appeals) then raise exception 'Rejected record exposed'; end if; end $$;
reset role;
begin;
set local role service_role;
select public.vf_founder_case_review(repeat('a',64),'00000000-0000-0000-0000-000000000002','{"publication":"published"}');
rollback;
do $$ begin
 if (select publication from public.rescue_cases where case_code='E')<>'rejected' then raise exception 'Rollback failed'; end if;
 if (select count(*) from public.audit_log)<>4 then raise exception 'Audit rollback failed'; end if;
end $$;
