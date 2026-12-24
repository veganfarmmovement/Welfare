#!/usr/bin/env bash
set -euo pipefail
psql -X -v ON_ERROR_STOP=1 -c "insert into public.donations(id,amount,status,upi_reference) values ('10000000-0000-0000-0000-000000000002',200,'pending','SYNTHETIC-2')"
review="set role service_role; select public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000002','verified');"
psql -X -v ON_ERROR_STOP=1 -c "begin; $review select pg_sleep(2); commit;" >/tmp/vf-review-a.log &
a=$!
psql -X -v ON_ERROR_STOP=1 -c "$review" >/tmp/vf-review-b.log &
b=$!
wait "$a"
wait "$b"
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin
 if (select count(*) from public.audit_log where module='Donations' and record_id='10000000-0000-0000-0000-000000000002')<>1 then raise exception 'Concurrent approval audit duplicated'; end if;
 if (select count(*) from public.public_donation_feed where donation_id='10000000-0000-0000-0000-000000000002' and amount=200)<>1 then raise exception 'Concurrent approval feed incorrect'; end if;
end $$;
SQL
echo 'Concurrent approval assertions passed'
