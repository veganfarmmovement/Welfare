#!/usr/bin/env bash
set -euo pipefail
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261224150000_expense_atomic_candidate.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261224150000_expense_atomic_candidate.sql
psql -X -v ON_ERROR_STOP=1 <<'SQL'
insert into public.expenses(id,amount,status) values ('20000000-0000-0000-0000-000000000001',150,'pending'),('20000000-0000-0000-0000-000000000002',150,'pending');
SQL
review="set role service_role; select public.vf_review_expense_atomic(repeat('a',64),"
set +e
psql -X -v ON_ERROR_STOP=1 -c "begin; $review '20000000-0000-0000-0000-000000000001','approved'); select pg_sleep(2); commit;" >/tmp/vf-expense-a.log 2>&1 &
a=$!
psql -X -v ON_ERROR_STOP=1 -c "$review '20000000-0000-0000-0000-000000000002','approved');" >/tmp/vf-expense-b.log 2>&1 &
b=$!
wait "$a"; ra=$?
wait "$b"; rb=$?
set -e
if [[ "$ra" == 0 && "$rb" != 0 ]]; then grep -q 'Insufficient available balance' /tmp/vf-expense-b.log
elif [[ "$rb" == 0 && "$ra" != 0 ]]; then grep -q 'Insufficient available balance' /tmp/vf-expense-a.log
else cat /tmp/vf-expense-{a,b}.log; exit 1; fi
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin
 if (select count(*) from public.expenses where status='approved')<>1 then raise exception 'Expense concurrency failed'; end if;
 if (select approved_expenses from public.public_financial_totals where id=true)<>150 then raise exception 'Expense aggregate mismatch'; end if;
 if (select count(*) from public.audit_log where module='Expenses')<>1 then raise exception 'Expense audit mismatch'; end if;
end $$;
begin;
select public.vf_review_expense_atomic(repeat('a',64),(select id from public.expenses where status='approved'),'reversed');
rollback;
do $$ begin
 if (select count(*) from public.expenses where status='approved')<>1 or (select count(*) from public.audit_log where module='Expenses')<>1 then raise exception 'Expense rollback failed'; end if;
end $$;
SQL
echo 'Expense concurrency and rollback assertions passed'
