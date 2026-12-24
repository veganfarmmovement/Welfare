#!/usr/bin/env bash
set -euo pipefail
psql -X -v ON_ERROR_STOP=1 <<'SQL'
insert into public.expenses(id,amount,status)
values
 ('41000000-0000-0000-0000-000000000036',25,'approved'),
 ('41000000-0000-0000-0000-000000000037',25,'approved'),
 ('41000000-0000-0000-0000-000000000038',25,'approved');
SQL
# Same idempotency key: concurrent duplicate submissions return one attempt.
start="select public.vf_expense_settlement_start_atomic(repeat('a',64),'41000000-0000-0000-0000-000000000036','51000000-0000-0000-0000-000000000036');"
psql -X -v ON_ERROR_STOP=1 -c "begin; $start select pg_sleep(2); commit;" >/tmp/vf-settle-same-a.log 2>&1 &
a=$!
psql -X -v ON_ERROR_STOP=1 -c "$start" >/tmp/vf-settle-same-b.log 2>&1 &
b=$!
wait "$a"; wait "$b"
# Distinct idempotency keys for the same expense: only one processing attempt is accepted.
set +e
psql -X -v ON_ERROR_STOP=1 -c "select public.vf_expense_settlement_start_atomic(repeat('a',64),'41000000-0000-0000-0000-000000000037','51000000-0000-0000-0000-000000000037');" >/tmp/vf-settle-distinct-a.log 2>&1 &
c=$!
psql -X -v ON_ERROR_STOP=1 -c "select public.vf_expense_settlement_start_atomic(repeat('a',64),'41000000-0000-0000-0000-000000000037','51000000-0000-0000-0000-000000000038');" >/tmp/vf-settle-distinct-b.log 2>&1 &
d=$!
wait "$c"; rc=$?
wait "$d"; rd=$?
set -e
if [[ "$rc" == 0 && "$rd" == 0 ]]; then echo "Both distinct concurrent attempts unexpectedly succeeded"; exit 1; fi
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
 if (select count(*) from public.payout_settlement_attempts where expense_id='41000000-0000-0000-0000-000000000036')<>1 then raise exception 'Same-key idempotency created duplicate attempts'; end if;
 if (select count(*) from public.payout_settlement_attempts where expense_id='41000000-0000-0000-0000-000000000037' and status='processing')<>1 then raise exception 'Concurrent distinct requests created multiple processing attempts'; end if;
end $$;
begin
 select public.vf_expense_settlement_start_atomic(repeat('a',64),'41000000-0000-0000-0000-000000000038','51000000-0000-0000-0000-000000000039');
 rollback;
end;
do $$
begin
 if (select status from public.expenses where id='41000000-0000-0000-0000-000000000038')<>'approved' then raise exception 'Settlement rollback changed expense status'; end if;
 if exists(select 1 from public.payout_settlement_attempts where expense_id='41000000-0000-0000-0000-000000000038') then raise exception 'Settlement rollback retained attempt'; end if;
end $$;
SQL
echo 'Concurrent payout start, idempotency and rollback assertions passed'
