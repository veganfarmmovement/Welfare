\set ON_ERROR_STOP on
-- Disposable fixture only; project appeal tests have already created rescue_cases.
alter table public.audit_log add column if not exists actor uuid, add column if not exists actor_role text, add column if not exists module text, add column if not exists record_id text;
create table public.fund_grant_applications(id uuid primary key,reference_code text unique,status text);
create table public.donations(id uuid primary key,amount numeric not null check(amount>0),status text not null check(status in ('pending','verified','rejected','reversed')),case_id uuid references public.rescue_cases(id),fund_grant_application_id uuid references public.fund_grant_applications(id),target_label text,verified_at timestamptz,upi_reference text);
create unique index synthetic_payment_reference on public.donations(lower(btrim(upi_reference)));
revoke all on public.donations from anon,authenticated;
\ir ../supabase/migrations/20261223200000_sprint01_atomic_donation_candidate.sql
\ir ../supabase/migrations/20261223200000_sprint01_atomic_donation_candidate.sql
insert into public.donations(id,amount,status,upi_reference) values ('10000000-0000-0000-0000-000000000001',100,'pending','SYNTHETIC-1');
set role anon;
do $$ begin
 if has_function_privilege(current_user,'public.vf_review_donation_atomic(text,uuid,text)','EXECUTE') or has_table_privilege(current_user,'public.donations','SELECT') then raise exception 'Anon finance access'; end if;
end $$;
reset role;
set role authenticated;
do $$ begin
 if has_function_privilege(current_user,'public.vf_review_donation_atomic(text,uuid,text)','EXECUTE') or has_table_privilege(current_user,'public.donations','SELECT') then raise exception 'Authenticated finance access'; end if;
end $$;
reset role;
set role service_role;
do $$ begin
 begin perform public.vf_review_donation_atomic(repeat('c',64),'10000000-0000-0000-0000-000000000001','verified'); raise exception 'Invalid session accepted'; exception when insufficient_privilege then null; end;
 begin perform public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000001',null); raise exception 'Null status accepted'; exception when invalid_parameter_value then null; end;
end $$;
select public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000001','verified');
select public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000001','verified');
reset role;
do $$ begin
 if (select status from public.donations limit 1)<>'verified' then raise exception 'Approval failed'; end if;
 if (select count(*) from public.audit_log where module='Donations')<>1 then raise exception 'Idempotency failed'; end if;
end $$;
begin;
set local role service_role;
select public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000001','reversed');
rollback;
do $$ begin
 if (select status from public.donations limit 1)<>'verified' or (select count(*) from public.audit_log where module='Donations')<>1 then raise exception 'Financial rollback failed'; end if;
end $$;
set role service_role;
select public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000001','reversed');
reset role;
do $$ begin
 if (select status from public.donations limit 1)<>'reversed' or (select count(*) from public.audit_log where module='Donations')<>2 then raise exception 'Reversal failed'; end if;
 begin insert into public.donations(id,amount,status,upi_reference) values(gen_random_uuid(),100,'pending',' synthetic-1 '); raise exception 'Duplicate reference accepted'; exception when unique_violation then null; end;
end $$;
\echo Financial synthetic assertions completed

-- Verify a missing donation fails without an audit event.
set role service_role;
do $$ begin
 begin perform public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000099','verified'); raise exception 'Missing donation accepted'; exception when no_data_found then null; end;
 begin perform public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000001','verified'); raise exception 'Reversed donation reopened'; exception when raise_exception then if sqlerrm <> 'Invalid donation transition' then raise; end if; end;
end $$;
reset role;
do $$ begin if (select count(*) from public.audit_log where module='Donations')<>2 then raise exception 'Failed mutation generated audit'; end if; end $$;
