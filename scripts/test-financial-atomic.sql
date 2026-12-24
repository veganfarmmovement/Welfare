\set ON_ERROR_STOP on
-- Disposable fixture only; project appeal tests have already created rescue_cases.
alter table public.audit_log add column if not exists actor uuid, add column if not exists actor_role text, add column if not exists module text, add column if not exists record_id text;
create table public.fund_grant_applications(id uuid primary key,reference_code text unique,status text);
create table public.donations(id uuid primary key,amount numeric not null check(amount>0),status text not null check(status in ('pending','verified','rejected','reversed')),case_id uuid references public.rescue_cases(id),fund_grant_application_id uuid references public.fund_grant_applications(id),target_label text,verified_at timestamptz,upi_reference text);
create table public.expenses(id uuid primary key,amount numeric not null check(amount>0),status text not null);
alter table public.donations add column show_name boolean default false, add column donor_name text, add column category text default 'Animal Welfare', add column created_at timestamptz default now();
create table public.public_donation_feed(donation_id uuid primary key, donor text, amount numeric, category text, case_id uuid, created_at timestamptz, target_label text);
create or replace function private.sync_public_donation_feed()
returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if TG_OP = 'DELETE' then
    delete from public.public_donation_feed where donation_id = old.id;
    return old;
  end if;
  if new.status = 'verified' then
    insert into public.public_donation_feed(
      donation_id, donor, amount, category, case_id, created_at, target_label
    )
    values (
      new.id,
      case when new.show_name then new.donor_name else 'Anonymous'::text end,
      new.amount, new.category, new.case_id, new.created_at, new.target_label
    )
    on conflict (donation_id) do update
    set donor = excluded.donor,
        amount = excluded.amount,
        category = excluded.category,
        case_id = excluded.case_id,
        created_at = excluded.created_at,
        target_label = excluded.target_label;
  else
    delete from public.public_donation_feed where donation_id = new.id;
  end if;
  return new;
end;
$function$;
revoke all on function private.sync_public_donation_feed() from public, anon, authenticated;

drop trigger if exists donations_sync_public_feed on public.donations;
create trigger donations_sync_public_feed
after insert or update or delete on public.donations
for each row execute function private.sync_public_donation_feed();

-- Exact historical guard_money() and both financial triggers from supabase-phase3.sql.
create or replace function public.guard_money() returns trigger language plpgsql security definer set search_path=public as $financial_guard$
declare bal numeric;
begin
  if TG_OP='DELETE' then
    if old.status in ('verified','approved','reversed') then raise exception 'Settled records cannot be deleted. Mark them reversed instead.'; end if;
    return old;
  end if;
  if old.status in ('verified','approved','reversed') and new.amount is distinct from old.amount then
    raise exception 'Settled amounts cannot be edited. Reverse the record and enter a new one.'; end if;
  if old.status in ('reversed') and new.status is distinct from old.status then raise exception 'A reversed record is final.'; end if;
  if TG_TABLE_NAME='expenses' and new.status='approved' and old.status is distinct from 'approved' then
    select coalesce((select sum(amount) from donations where status='verified'),0)-coalesce((select sum(amount) from expenses where status='approved'),0) into bal;
    if new.amount>bal then raise exception 'Expense exceeds the available balance'; end if;
  end if;
  return new;
end $financial_guard$;
drop trigger if exists guard_don on donations; create trigger guard_don before update or delete on donations for each row execute function guard_money();
drop trigger if exists guard_exp on expenses;  create trigger guard_exp before update or delete on expenses  for each row execute function guard_money();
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
 if (select count(*) from public.public_donation_feed where amount=100 and donor='Anonymous')<>1 then raise exception 'Public feed approval failed'; end if;
end $$;
begin;
set local role service_role;
select public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000001','reversed');
rollback;
do $$ begin
 if (select status from public.donations limit 1)<>'verified' or (select count(*) from public.audit_log where module='Donations')<>1 then raise exception 'Financial rollback failed'; end if;
 if (select count(*) from public.public_donation_feed)<>1 then raise exception 'Public feed rollback failed'; end if;
end $$;
set role service_role;
select public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000001','reversed');
reset role;
do $$ begin
 if (select status from public.donations limit 1)<>'reversed' or (select count(*) from public.audit_log where module='Donations')<>2 then raise exception 'Reversal failed'; end if;
 if exists(select 1 from public.public_donation_feed) then raise exception 'Reversed donation leaked to feed'; end if;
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

-- Historical net/gross allocation reporting: preserve submitted amounts, never recompute old allocations.
alter table public.donations add column gross_amount numeric, add column operating_allocation numeric;
create table public.public_financial_totals(id boolean primary key,verified_donations numeric,approved_expenses numeric,operating_allocations numeric,updated_at timestamptz);
-- Public financial transparency: distinguish gross received donations from net project allocations,
-- and expose only aggregate expense-record counts so an empty expense table is not presented as
-- proof that no spending occurred.
ALTER TABLE public.public_financial_totals
  ADD COLUMN IF NOT EXISTS verified_gross_received numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS expense_record_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS approved_expense_record_count integer NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION private.refresh_public_financial_totals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
begin
  insert into public.public_financial_totals(
    id, verified_donations, approved_expenses, operating_allocations,
    verified_gross_received, expense_record_count, approved_expense_record_count, updated_at
  )
  values (
    true,
    (select coalesce(sum(amount),0) from public.donations where status='verified'),
    (select coalesce(sum(amount),0) from public.expenses where status='approved'),
    (select coalesce(sum(operating_allocation),0) from public.donations where status='verified'),
    (select coalesce(sum(coalesce(gross_amount,amount)),0) from public.donations where status='verified'),
    (select count(*)::integer from public.expenses),
    (select count(*)::integer from public.expenses where status='approved'),
    now()
  )
  on conflict (id) do update
  set verified_donations=excluded.verified_donations,
      approved_expenses=excluded.approved_expenses,
      operating_allocations=excluded.operating_allocations,
      verified_gross_received=excluded.verified_gross_received,
      expense_record_count=excluded.expense_record_count,
      approved_expense_record_count=excluded.approved_expense_record_count,
      updated_at=excluded.updated_at;
  if TG_OP='DELETE' then return OLD; else return NEW; end if;
end
$function$;

UPDATE public.public_financial_totals
SET verified_gross_received=(SELECT coalesce(sum(coalesce(gross_amount,amount)),0) FROM public.donations WHERE status='verified'),
    expense_record_count=(SELECT count(*)::integer FROM public.expenses),
    approved_expense_record_count=(SELECT count(*)::integer FROM public.expenses WHERE status='approved'),
    updated_at=now()
WHERE id=true;

create trigger synthetic_totals_donation after insert or update or delete on public.donations for each row execute function private.refresh_public_financial_totals();
create trigger synthetic_totals_expense after insert or update or delete on public.expenses for each row execute function private.refresh_public_financial_totals();
insert into public.donations(id,amount,gross_amount,operating_allocation,status,upi_reference) values ('10000000-0000-0000-0000-000000000003',800,1000,200,'pending','SYNTHETIC-3');
set role service_role;
select public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000003','verified');
select public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000003','verified');
reset role;
do $$ begin
 if not exists(select 1 from public.public_financial_totals where verified_donations=800 and verified_gross_received=1000 and operating_allocations=200) then raise exception 'Allocation aggregate mismatch'; end if;
 if not exists(select 1 from public.donations where upi_reference='SYNTHETIC-3' and amount=800 and gross_amount=1000 and operating_allocation=200) then raise exception 'Allocation changed'; end if;
end $$;
set role service_role;
select public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000003','reversed');
reset role;
do $$ begin
 if not exists(select 1 from public.public_financial_totals where verified_donations=0 and verified_gross_received=0 and operating_allocations=0) then raise exception 'Reversal aggregate mismatch'; end if;
end $$;
-- Reversal safety: protect approved spending and audit/feed integrity.
insert into public.donations(id,amount,status,upi_reference) values ('10000000-0000-0000-0000-000000000004',200,'pending','SYNTHETIC-4');
set role service_role;
select public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000004','verified');
reset role;
insert into public.expenses(id,amount,status) values ('20000000-0000-0000-0000-000000000010',150,'approved');
set role service_role;
do $$
begin
  begin
    perform public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000004','reversed');
    raise exception 'Funded donation incorrectly reversed';
  exception when check_violation then
    if sqlerrm <> 'Donation reversal would exceed available funds' then raise; end if;
  end;
end $$;
reset role;
do $$
begin
  if (select status from public.donations where id='10000000-0000-0000-0000-000000000004') <> 'verified' then raise exception 'Rejected reversal mutated donation'; end if;
  if (select count(*) from public.public_donation_feed where donation_id='10000000-0000-0000-0000-000000000004') <> 1 then raise exception 'Rejected reversal removed public feed'; end if;
  if (select count(*) from public.audit_log where module='Donations' and record_id='10000000-0000-0000-0000-000000000004') <> 1 then raise exception 'Rejected reversal created duplicate audit'; end if;
  if (select verified_donations - approved_expenses from public.public_financial_totals where id=true) <> 50 then raise exception 'Incorrect protected financial balance'; end if;
end $$;

-- Return disposable fixture to zero for independent concurrent-expense tests.
update public.expenses set status='reversed' where id='20000000-0000-0000-0000-000000000010';
set role service_role;
select public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000004','reversed');
reset role;
do $$
begin
 if (select verified_donations - approved_expenses from public.public_financial_totals where id=true) <> 0 then raise exception 'Cleanup ledger imbalance'; end if;
end $$;
