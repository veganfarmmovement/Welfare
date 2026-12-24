\set ON_ERROR_STOP on
-- Exact historical audit trigger function copied from supabase-phase2.sql.
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $function$ select null::uuid $function$;
create table if not exists public.profiles(id uuid primary key,role text,email text);
alter table public.audit_log add column if not exists actor_email text, add column if not exists old_values jsonb, add column if not exists new_values jsonb;
create or replace function public.audit_row() returns trigger language plpgsql security definer set search_path=public as $$
declare o jsonb; n jsonb; r text; e text; d text;
begin
  o := case when TG_OP in ('UPDATE','DELETE') then to_jsonb(OLD) end;
  n := case when TG_OP in ('INSERT','UPDATE') then to_jsonb(NEW) end;
  select role, email into r, e from profiles where id=auth.uid();
  d := case when o is not null and n is not null and (o->>'status') is distinct from (n->>'status') then 'status: '||coalesce(o->>'status','-')||' -> '||coalesce(n->>'status','-')
            when o is not null and n is not null and (o->>'publication') is distinct from (n->>'publication') then 'publication: '||coalesce(o->>'publication','-')||' -> '||coalesce(n->>'publication','-')
            else null end;
  insert into audit_log(actor,actor_email,actor_role,action,module,record_ref,record_id,detail,old_values,new_values)
  values(auth.uid(), e, case when auth.uid() is null then 'public' else coalesce(r,'unknown') end, TG_OP, TG_TABLE_NAME,
         TG_TABLE_NAME, coalesce(coalesce(n,o)->>'id', coalesce(n,o)->>'key'), d, o, n);
  return coalesce(NEW,OLD);
end $$;


drop trigger if exists audit_donations on public.donations;
create trigger audit_donations after insert or update or delete on public.donations for each row execute function public.audit_row();
drop trigger if exists audit_expenses on public.expenses;
create trigger audit_expenses after insert or update or delete on public.expenses for each row execute function public.audit_row();
insert into public.donations(id,amount,status,upi_reference) values ('10000000-0000-0000-0000-000000000005',50,'pending','SYNTHETIC-AUDIT');
set role service_role;
select public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000005','verified');
select public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000005','verified');
reset role;
do $check$
begin
 if (select count(*) from public.audit_log where record_id='10000000-0000-0000-0000-000000000005' and module='donations' and action='UPDATE')<>1 then raise exception 'Historical row-change audit missing or duplicated'; end if;
 if (select count(*) from public.audit_log where record_id='10000000-0000-0000-0000-000000000005' and module='Donations' and action='Donation verified')<>1 then raise exception 'Logical Founder audit missing or duplicated'; end if;
 if (select old_values->>'status' from public.audit_log where record_id='10000000-0000-0000-0000-000000000005' and module='donations' and action='UPDATE')<>'pending' then raise exception 'Historical old state missing'; end if;
 if (select new_values->>'status' from public.audit_log where record_id='10000000-0000-0000-0000-000000000005' and module='donations' and action='UPDATE')<>'verified' then raise exception 'Historical new state missing'; end if;
end $check$;
set role service_role;
select public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000005','reversed');
reset role;
do $check$
begin
 if (select count(*) from public.audit_log where record_id='10000000-0000-0000-0000-000000000005')<>5 then raise exception 'Expected insert plus two decisions and two row changes'; end if;
 if (select count(*) from public.audit_log where record_id='10000000-0000-0000-0000-000000000005' and module='donations' and action='UPDATE')<>2 then raise exception 'Missing reversal row audit'; end if;
end $check$;
\echo Historical audit equivalence assertions passed
