\set ON_ERROR_STOP on
-- Disposable-only duplicate payout test. Do not mutate historical references.
\ir ../supabase/migrations/20261224180000_payout_reference_candidate.sql
\ir ../supabase/migrations/20261224180000_payout_reference_candidate.sql
create temporary table vf_payout_baseline as select approved_expenses from public.public_financial_totals where id=true;
insert into public.donations(id,amount,status,upi_reference) values ('10000000-0000-0000-0000-000000000006',500,'pending','SYNTHETIC-PAYOUT-FUNDS');
set role service_role;
select public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000006','verified');
reset role;
insert into public.expenses(id,amount,status,payout_reference) values
 ('20000000-0000-0000-0000-000000000020',100,'pending','BANK-DEMO-PAYOUT'),
 ('20000000-0000-0000-0000-000000000021',100,'pending',' bank-demo-payout ');
set role service_role;
select public.vf_review_expense_atomic(repeat('a',64),'20000000-0000-0000-0000-000000000020','approved');
do $check$
begin
  begin
    perform public.vf_review_expense_atomic(repeat('a',64),'20000000-0000-0000-0000-000000000021','approved');
    raise exception 'Duplicate settled payout was accepted';
  exception when unique_violation then null;
  end;
end $check$;
select public.vf_review_expense_atomic(repeat('a',64),'20000000-0000-0000-0000-000000000020','approved');
reset role;
do $check$
begin
  if (select status from public.expenses where id='20000000-0000-0000-0000-000000000021') <> 'pending'
    then raise exception 'Duplicate payment changed rejected expense'; end if;
  if (select count(*) from public.audit_log where module='Expenses' and record_id='20000000-0000-0000-0000-000000000020') <> 1
    then raise exception 'Duplicate approved expense logical audit'; end if;
  if (select count(*) from public.audit_log where module='Expenses' and record_id='20000000-0000-0000-0000-000000000021') <> 0
    then raise exception 'Blocked payout created decision audit'; end if;
  if (select approved_expenses from public.public_financial_totals where id=true) <> (select approved_expenses + 100 from vf_payout_baseline)
    then raise exception 'Duplicate payout changed public financial totals'; end if;
  if (select count(*) from public.expenses where status='approved' and lower(btrim(payout_reference))='bank-demo-payout')<>1
    then raise exception 'Normalized payout index did not preserve uniqueness'; end if;
end $check$;
set role anon;
do $check$ begin
 if has_function_privilege(current_user,'public.vf_review_expense_atomic(text,uuid,text)','EXECUTE') then raise exception 'Anon allowed expense approval'; end if;
end $check$;
reset role;
\echo Payout reference integrity assertions passed
