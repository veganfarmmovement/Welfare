-- Directive 036 follow-up: harden immutable settlement evidence, reference normalization,
-- expense record integrity and authoritative Founder financial metrics.
-- Disposable/isolated integration only. Never apply to hosted Welfare without separate approval.
begin;

-- Remove every whitespace character, not only leading/trailing spaces, and compare
-- the exact same canonical form across both settlement and expense records.
drop index if exists public.vf_expenses_settled_payout_reference_unique;
create unique index vf_expenses_settled_payout_reference_unique
  on public.expenses (
    lower(regexp_replace(btrim(payout_reference), '[[:space:]]+', '', 'g'))
  )
  where payout_reference is not null and btrim(payout_reference) <> '' and status='paid';

-- The historical guard protects approved/reversed expenses. Settlement states must
-- also be immutable with respect to amount and deletion.
create or replace function private.vf_guard_settlement_expense_immutability()
returns trigger
language plpgsql
security invoker
set search_path=''
as $guard$
begin
  if tg_op='DELETE' then
    if old.status in ('approved','processing','paid','failed','reversed') then
      raise exception 'Committed or historical expense records cannot be deleted'
        using errcode='42501';
    end if;
    return old;
  end if;
  if old.status in ('approved','processing','paid','failed','reversed')
     and new.amount is distinct from old.amount then
    raise exception 'Committed or historical expense amounts cannot be edited'
      using errcode='42501';
  end if;
  return new;
end
$guard$;
revoke all on function private.vf_guard_settlement_expense_immutability() from public,anon,authenticated,service_role;
drop trigger if exists vf_settlement_expense_immutability on public.expenses;
create trigger vf_settlement_expense_immutability
before update of amount or delete on public.expenses
for each row execute function private.vf_guard_settlement_expense_immutability();

-- Settlement attempts can only be changed by the audited SECURITY DEFINER RPCs.
-- Their events are append-only; attempts cannot be deleted or rewritten after a terminal state.
create or replace function private.vf_guard_settlement_attempt_mutation()
returns trigger
language plpgsql
security invoker
set search_path=''
as $attempt_guard$
begin
  if tg_op='DELETE' then
    raise exception 'Settlement attempts are immutable and cannot be deleted'
      using errcode='42501';
  end if;
  if current_user <> 'postgres'
     or coalesce(current_setting('vf.settlement_rpc',true),'') <> 'settlement_atomic'
     or old.status <> 'processing'
     or new.status not in ('processing','paid','failed') then
    raise exception 'Settlement attempt changes require an authorized settlement RPC'
      using errcode='42501';
  end if;
  return new;
end
$attempt_guard$;
revoke all on function private.vf_guard_settlement_attempt_mutation() from public,anon,authenticated,service_role;
drop trigger if exists vf_settlement_attempt_guard on public.payout_settlement_attempts;
create trigger vf_settlement_attempt_guard
before update or delete on public.payout_settlement_attempts
for each row execute function private.vf_guard_settlement_attempt_mutation();

-- Explicitly remove any direct table write grants from service_role. The Edge Function
-- reads attempt metadata; writes occur only through the SECURITY DEFINER RPCs.
revoke all on public.payout_settlement_attempts from public,anon,authenticated,service_role;
grant select on public.payout_settlement_attempts to service_role;
revoke all on public.payout_settlement_events from public,anon,authenticated,service_role;

-- A restrictive Storage policy overrides any broader permissive client policy.
-- It denies only this private bucket and leaves unrelated buckets unchanged.
drop policy if exists vf_settlement_evidence_client_deny on storage.objects;
create policy vf_settlement_evidence_client_deny on storage.objects
as restrictive
for all to anon,authenticated
using (bucket_id <> 'expense-settlement-evidence')
with check (bucket_id <> 'expense-settlement-evidence');

-- Evidence must belong to the exact expense/attempt and must already exist in the
-- private Storage bucket. The Edge Function separately hashes the actual bytes.
create or replace function public.vf_expense_settlement_evidence_atomic(
  p_token_hash text,p_settlement_id uuid,p_object_path text,p_sha256 text,p_mime text,p_size bigint
) returns jsonb
language plpgsql
security definer
set search_path=''
as $evidence$
declare a public.payout_settlement_attempts; marker text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_sha256 is null or length(p_sha256)<>64 or p_sha256 ~ '[^0-9a-f]'
     or p_mime is null or p_mime not in ('application/pdf','image/jpeg','image/png')
     or p_size is null or p_size not between 1 and 5242880
  then raise exception 'Invalid settlement evidence metadata' using errcode='22023'; end if;
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  if p_object_path is null
     or p_object_path <> a.expense_id::text||'/'||a.id::text||'/'||p_sha256
     or not exists (
       select 1 from storage.objects o
       where o.bucket_id='expense-settlement-evidence' and o.name=p_object_path
     )
  then raise exception 'Evidence object does not belong to this expense and settlement attempt' using errcode='22023'; end if;
  if a.status<>'processing' or a.evidence_path is not null then
    raise exception 'Evidence cannot be replaced or attached to a non-processing attempt' using errcode='22023';
  end if;
  marker:=coalesce(current_setting('vf.settlement_rpc',true),'');
  perform pg_catalog.set_config('vf.settlement_rpc','settlement_atomic',true);
  update public.payout_settlement_attempts set evidence_path=p_object_path,evidence_sha256=p_sha256,
    evidence_mime=p_mime,evidence_size=p_size,uploaded_at=now(),uploaded_by_role='founder',
    uploader_session_hash=p_token_hash,updated_at=now()
    where id=p_settlement_id returning * into a;
  perform pg_catalog.set_config('vf.settlement_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,a.expense_id,'evidence_attached','founder',p_token_hash,
      jsonb_build_object('sha256',p_sha256,'mime',p_mime,'size',p_size));
  return to_jsonb(a);
end
$evidence$;

create or replace function public.vf_expense_settlement_verify_atomic(
  p_token_hash text,p_settlement_id uuid,p_payout_reference text,p_expected_sha256 text
) returns jsonb
language plpgsql
security definer
set search_path=''
as $verify$
declare a public.payout_settlement_attempts; e public.expenses; normalized text; marker text; attempt_marker text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_payout_reference is null or length(btrim(p_payout_reference)) not between 3 and 160
     or btrim(p_payout_reference) !~ '^[A-Za-z0-9][A-Za-z0-9 ._:/-]{1,159}$'
  then raise exception 'Invalid payout reference' using errcode='22023'; end if;
  normalized:=lower(regexp_replace(btrim(p_payout_reference),'[[:space:]]+','','g'));
  if normalized !~ '^[a-z0-9._:/-]{3,160}$' then raise exception 'Invalid normalized payout reference' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(782601,1);
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  select * into strict e from public.expenses where id=a.expense_id for update;
  if a.status<>'processing' or e.status<>'processing' or a.evidence_path is null
     or a.evidence_sha256 is null or p_expected_sha256 is null
     or p_expected_sha256 !~ '^[0-9a-f]{64}$'
     or a.evidence_sha256 is distinct from p_expected_sha256
     or a.evidence_path <> e.id::text||'/'||a.id::text||'/'||a.evidence_sha256
  then raise exception 'Verified evidence is required before settlement' using errcode='23514'; end if;
  attempt_marker:=coalesce(current_setting('vf.settlement_rpc',true),'');
  perform pg_catalog.set_config('vf.settlement_rpc','settlement_atomic',true);
  update public.payout_settlement_attempts set status='paid',payout_reference=btrim(p_payout_reference),
    normalized_reference=normalized,verified_by_role='founder',verifier_session_hash=p_token_hash,
    verified_at=now(),updated_at=now() where id=p_settlement_id returning * into a;
  perform pg_catalog.set_config('vf.settlement_rpc',attempt_marker,true);
  marker:=coalesce(current_setting('vf.financial_rpc',true),'');
  perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
  update public.expenses set status='paid',payout_reference=btrim(p_payout_reference) where id=e.id returning * into e;
  perform pg_catalog.set_config('vf.financial_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,e.id,'settled','founder',p_token_hash,jsonb_build_object('reference_normalized',normalized,'evidence_sha256',a.evidence_sha256));
  insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail)
    values(null,'founder','Expenses','Expense paid / settled',e.id::text,e.id::text,
      'Settlement verified with independent evidence; payout reference retained in settlement ledger');
  return to_jsonb(a);
end
$verify$;

create or replace function public.vf_expense_settlement_fail_atomic(
  p_token_hash text,p_settlement_id uuid,p_reason text
) returns jsonb
language plpgsql
security definer
set search_path=''
as $fail$
declare a public.payout_settlement_attempts; e public.expenses; marker text; attempt_marker text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_reason is null or length(btrim(p_reason)) not between 3 and 500
  then raise exception 'A payment failure reason is required' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(782601,1);
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  select * into strict e from public.expenses where id=a.expense_id for update;
  if a.status<>'processing' or e.status<>'processing' then raise exception 'Only processing settlements can fail' using errcode='22023'; end if;
  attempt_marker:=coalesce(current_setting('vf.settlement_rpc',true),'');
  perform pg_catalog.set_config('vf.settlement_rpc','settlement_atomic',true);
  update public.payout_settlement_attempts set status='failed',failure_reason=btrim(p_reason),updated_at=now()
    where id=p_settlement_id returning * into a;
  perform pg_catalog.set_config('vf.settlement_rpc',attempt_marker,true);
  marker:=coalesce(current_setting('vf.financial_rpc',true),'');
  perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
  update public.expenses set status='failed' where id=e.id returning * into e;
  perform pg_catalog.set_config('vf.financial_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,e.id,'failed','founder',p_token_hash,jsonb_build_object('reason',btrim(p_reason)));
  insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail)
    values(null,'founder','Expenses','Expense settlement failed',e.id::text,e.id::text,'Payment attempt failed; retry requires a new idempotency key');
  return to_jsonb(a);
end
$fail$;

create or replace function public.vf_founder_settlement_dashboard(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path=''
as $dashboard$
declare result jsonb;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  select jsonb_build_object(
    'snapshot_at',now(),
    'donations_received',coalesce((select sum(coalesce(gross_amount,amount)) from public.donations where status='verified'),0),
    'donations_verified',coalesce((select count(*) from public.donations where status='verified'),0),
    'funds_allocated',coalesce((select sum(amount) from public.donations where status='verified'),0),
    'expenses_approved',coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid')),0),
    'expenses_paid',coalesce((select sum(amount) from public.expenses where status='paid'),0),
    'remaining_available_balance',
      coalesce((select sum(amount) from public.donations where status='verified'),0)
      -coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid')),0),
    'approved_unpaid',coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from public.expenses e where e.status='approved'),'[]'::jsonb),
    'processing',coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from public.expenses e where e.status='processing'),'[]'::jsonb),
    'failed',coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from public.expenses e where e.status='failed'),'[]'::jsonb),
    'settlements',coalesce((select jsonb_agg(jsonb_build_object('attempt',to_jsonb(a),'events',
       coalesce((select jsonb_agg(to_jsonb(ev) order by ev.created_at,ev.id) from public.payout_settlement_events ev where ev.settlement_id=a.id),'[]'::jsonb))
       order by a.created_at desc) from public.payout_settlement_attempts a),'[]'::jsonb)
  ) into result;
  return result;
end
$dashboard$;

revoke all on function public.vf_expense_settlement_evidence_atomic(text,uuid,text,text,text,bigint),
 public.vf_expense_settlement_verify_atomic(text,uuid,text,text),
 public.vf_expense_settlement_fail_atomic(text,uuid,text),
 public.vf_founder_settlement_dashboard(text) from public,anon,authenticated;
grant execute on function public.vf_expense_settlement_evidence_atomic(text,uuid,text,text,text,bigint),
 public.vf_expense_settlement_verify_atomic(text,uuid,text,text),
 public.vf_expense_settlement_fail_atomic(text,uuid,text),
 public.vf_founder_settlement_dashboard(text) to service_role;

commit;

     or p_mime is null or p_mime not in ('application/pdf','image/jpeg','image/png')
     or p_size is null or p_size not between 1 and 5242880
  then raise exception 'Invalid settlement evidence metadata' using errcode='22023'; end if;
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  if p_object_path is null
     or p_object_path <> a.expense_id::text||'/'||a.id::text||'/'||p_sha256
     or not exists (
       select 1 from storage.objects o
       where o.bucket_id='expense-settlement-evidence' and o.name=p_object_path
     )
  then raise exception 'Evidence object does not belong to this expense and settlement attempt' using errcode='22023'; end if;
  if a.status<>'processing' or a.evidence_path is not null then
    raise exception 'Evidence cannot be replaced or attached to a non-processing attempt' using errcode='22023';
  end if;
  marker:=coalesce(current_setting('vf.settlement_rpc',true),'');
  perform pg_catalog.set_config('vf.settlement_rpc','settlement_atomic',true);
  update public.payout_settlement_attempts set evidence_path=p_object_path,evidence_sha256=p_sha256,
    evidence_mime=p_mime,evidence_size=p_size,uploaded_at=now(),uploaded_by_role='founder',
    uploader_session_hash=p_token_hash,updated_at=now()
    where id=p_settlement_id returning * into a;
  perform pg_catalog.set_config('vf.settlement_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,a.expense_id,'evidence_attached','founder',p_token_hash,
      jsonb_build_object('sha256',p_sha256,'mime',p_mime,'size',p_size));
  return to_jsonb(a);
end
$evidence$;

create or replace function public.vf_expense_settlement_verify_atomic(
  p_token_hash text,p_settlement_id uuid,p_payout_reference text,p_expected_sha256 text
) returns jsonb
language plpgsql
security definer
set search_path=''
as $verify$
declare a public.payout_settlement_attempts; e public.expenses; normalized text; marker text; attempt_marker text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_payout_reference is null or length(btrim(p_payout_reference)) not between 3 and 160
     or btrim(p_payout_reference) !~ '^[A-Za-z0-9][A-Za-z0-9 ._:/-]{1,159}$'
  then raise exception 'Invalid payout reference' using errcode='22023'; end if;
  normalized:=lower(regexp_replace(btrim(p_payout_reference),'[[:space:]]+','','g'));
  if normalized !~ '^[a-z0-9._:/-]{3,160}$' then raise exception 'Invalid normalized payout reference' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(782601,1);
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  select * into strict e from public.expenses where id=a.expense_id for update;
  if a.status<>'processing' or e.status<>'processing' or a.evidence_path is null
     or a.evidence_sha256 is null or p_expected_sha256 is null
     or p_expected_sha256 !~ '^[0-9a-f]{64}$'
     or a.evidence_sha256 is distinct from p_expected_sha256
     or a.evidence_path <> e.id::text||'/'||a.id::text||'/'||a.evidence_sha256
  then raise exception 'Verified evidence is required before settlement' using errcode='23514'; end if;
  attempt_marker:=coalesce(current_setting('vf.settlement_rpc',true),'');
  perform pg_catalog.set_config('vf.settlement_rpc','settlement_atomic',true);
  update public.payout_settlement_attempts set status='paid',payout_reference=btrim(p_payout_reference),
    normalized_reference=normalized,verified_by_role='founder',verifier_session_hash=p_token_hash,
    verified_at=now(),updated_at=now() where id=p_settlement_id returning * into a;
  perform pg_catalog.set_config('vf.settlement_rpc',attempt_marker,true);
  marker:=coalesce(current_setting('vf.financial_rpc',true),'');
  perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
  update public.expenses set status='paid',payout_reference=btrim(p_payout_reference) where id=e.id returning * into e;
  perform pg_catalog.set_config('vf.financial_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,e.id,'settled','founder',p_token_hash,jsonb_build_object('reference_normalized',normalized,'evidence_sha256',a.evidence_sha256));
  insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail)
    values(null,'founder','Expenses','Expense paid / settled',e.id::text,e.id::text,
      'Settlement verified with independent evidence; payout reference retained in settlement ledger');
  return to_jsonb(a);
end
$verify$;

create or replace function public.vf_expense_settlement_fail_atomic(
  p_token_hash text,p_settlement_id uuid,p_reason text
) returns jsonb
language plpgsql
security definer
set search_path=''
as $fail$
declare a public.payout_settlement_attempts; e public.expenses; marker text; attempt_marker text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_reason is null or length(btrim(p_reason)) not between 3 and 500
  then raise exception 'A payment failure reason is required' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(782601,1);
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  select * into strict e from public.expenses where id=a.expense_id for update;
  if a.status<>'processing' or e.status<>'processing' then raise exception 'Only processing settlements can fail' using errcode='22023'; end if;
  attempt_marker:=coalesce(current_setting('vf.settlement_rpc',true),'');
  perform pg_catalog.set_config('vf.settlement_rpc','settlement_atomic',true);
  update public.payout_settlement_attempts set status='failed',failure_reason=btrim(p_reason),updated_at=now()
    where id=p_settlement_id returning * into a;
  perform pg_catalog.set_config('vf.settlement_rpc',attempt_marker,true);
  marker:=coalesce(current_setting('vf.financial_rpc',true),'');
  perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
  update public.expenses set status='failed' where id=e.id returning * into e;
  perform pg_catalog.set_config('vf.financial_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,e.id,'failed','founder',p_token_hash,jsonb_build_object('reason',btrim(p_reason)));
  insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail)
    values(null,'founder','Expenses','Expense settlement failed',e.id::text,e.id::text,'Payment attempt failed; retry requires a new idempotency key');
  return to_jsonb(a);
end
$fail$;

create or replace function public.vf_founder_settlement_dashboard(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path=''
as $dashboard$
declare result jsonb;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  select jsonb_build_object(
    'snapshot_at',now(),
    'donations_received',coalesce((select sum(coalesce(gross_amount,amount)) from public.donations where status='verified'),0),
    'donations_verified',coalesce((select count(*) from public.donations where status='verified'),0),
    'funds_allocated',coalesce((select sum(amount) from public.donations where status='verified'),0),
    'expenses_approved',coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid')),0),
    'expenses_paid',coalesce((select sum(amount) from public.expenses where status='paid'),0),
    'remaining_available_balance',
      coalesce((select sum(amount) from public.donations where status='verified'),0)
      -coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid')),0),
    'approved_unpaid',coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from public.expenses e where e.status='approved'),'[]'::jsonb),
    'processing',coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from public.expenses e where e.status='processing'),'[]'::jsonb),
    'failed',coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from public.expenses e where e.status='failed'),'[]'::jsonb),
    'settlements',coalesce((select jsonb_agg(jsonb_build_object('attempt',to_jsonb(a),'events',
       coalesce((select jsonb_agg(to_jsonb(ev) order by ev.created_at,ev.id) from public.payout_settlement_events ev where ev.settlement_id=a.id),'[]'::jsonb))
       order by a.created_at desc) from public.payout_settlement_attempts a),'[]'::jsonb)
  ) into result;
  return result;
end
$dashboard$;

revoke all on function public.vf_expense_settlement_evidence_atomic(text,uuid,text,text,text,bigint),
 public.vf_expense_settlement_verify_atomic(text,uuid,text,text),
 public.vf_expense_settlement_fail_atomic(text,uuid,text),
 public.vf_founder_settlement_dashboard(text) from public,anon,authenticated;
grant execute on function public.vf_expense_settlement_evidence_atomic(text,uuid,text,text,text,bigint),
 public.vf_expense_settlement_verify_atomic(text,uuid,text,text),
 public.vf_expense_settlement_fail_atomic(text,uuid,text),
 public.vf_founder_settlement_dashboard(text) to service_role;

commit;

     or p_mime is null or p_mime not in ('application/pdf','image/jpeg','image/png')
     or p_size is null or p_size not between 1 and 5242880
  then raise exception 'Invalid settlement evidence metadata' using errcode='22023'; end if;
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  if p_object_path is null
     or p_object_path <> a.expense_id::text||'/'||a.id::text||'/'||p_sha256
     or not exists (
       select 1 from storage.objects o
       where o.bucket_id='expense-settlement-evidence' and o.name=p_object_path
     )
  then raise exception 'Evidence object does not belong to this expense and settlement attempt' using errcode='22023'; end if;
  if a.status<>'processing' or a.evidence_path is not null then
    raise exception 'Evidence cannot be replaced or attached to a non-processing attempt' using errcode='22023';
  end if;
  marker:=coalesce(current_setting('vf.settlement_rpc',true),'');
  perform pg_catalog.set_config('vf.settlement_rpc','settlement_atomic',true);
  update public.payout_settlement_attempts set evidence_path=p_object_path,evidence_sha256=p_sha256,
    evidence_mime=p_mime,evidence_size=p_size,uploaded_at=now(),uploaded_by_role='founder',
    uploader_session_hash=p_token_hash,updated_at=now()
    where id=p_settlement_id returning * into a;
  perform pg_catalog.set_config('vf.settlement_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,a.expense_id,'evidence_attached','founder',p_token_hash,
      jsonb_build_object('sha256',p_sha256,'mime',p_mime,'size',p_size));
  return to_jsonb(a);
end
$evidence$;

create or replace function public.vf_expense_settlement_verify_atomic(
  p_token_hash text,p_settlement_id uuid,p_payout_reference text,p_expected_sha256 text
) returns jsonb
language plpgsql
security definer
set search_path=''
as $verify$
declare a public.payout_settlement_attempts; e public.expenses; normalized text; marker text; attempt_marker text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_payout_reference is null or length(btrim(p_payout_reference)) not between 3 and 160
     or btrim(p_payout_reference) !~ '^[A-Za-z0-9][A-Za-z0-9 ._:/-]{1,159}$'
  then raise exception 'Invalid payout reference' using errcode='22023'; end if;
  normalized:=lower(regexp_replace(btrim(p_payout_reference),'[[:space:]]+','','g'));
  if normalized !~ '^[a-z0-9._:/-]{3,160}$' then raise exception 'Invalid normalized payout reference' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(782601,1);
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  select * into strict e from public.expenses where id=a.expense_id for update;
  if a.status<>'processing' or e.status<>'processing' or a.evidence_path is null
     or a.evidence_sha256 is null or p_expected_sha256 is null
     or p_expected_sha256 !~ '^[0-9a-f]{64}$'
     or a.evidence_sha256 is distinct from p_expected_sha256
     or a.evidence_path <> e.id::text||'/'||a.id::text||'/'||a.evidence_sha256
  then raise exception 'Verified evidence is required before settlement' using errcode='23514'; end if;
  attempt_marker:=coalesce(current_setting('vf.settlement_rpc',true),'');
  perform pg_catalog.set_config('vf.settlement_rpc','settlement_atomic',true);
  update public.payout_settlement_attempts set status='paid',payout_reference=btrim(p_payout_reference),
    normalized_reference=normalized,verified_by_role='founder',verifier_session_hash=p_token_hash,
    verified_at=now(),updated_at=now() where id=p_settlement_id returning * into a;
  perform pg_catalog.set_config('vf.settlement_rpc',attempt_marker,true);
  marker:=coalesce(current_setting('vf.financial_rpc',true),'');
  perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
  update public.expenses set status='paid',payout_reference=btrim(p_payout_reference) where id=e.id returning * into e;
  perform pg_catalog.set_config('vf.financial_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,e.id,'settled','founder',p_token_hash,jsonb_build_object('reference_normalized',normalized,'evidence_sha256',a.evidence_sha256));
  insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail)
    values(null,'founder','Expenses','Expense paid / settled',e.id::text,e.id::text,
      'Settlement verified with independent evidence; payout reference retained in settlement ledger');
  return to_jsonb(a);
end
$verify$;

create or replace function public.vf_expense_settlement_fail_atomic(
  p_token_hash text,p_settlement_id uuid,p_reason text
) returns jsonb
language plpgsql
security definer
set search_path=''
as $fail$
declare a public.payout_settlement_attempts; e public.expenses; marker text; attempt_marker text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_reason is null or length(btrim(p_reason)) not between 3 and 500
  then raise exception 'A payment failure reason is required' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(782601,1);
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  select * into strict e from public.expenses where id=a.expense_id for update;
  if a.status<>'processing' or e.status<>'processing' then raise exception 'Only processing settlements can fail' using errcode='22023'; end if;
  attempt_marker:=coalesce(current_setting('vf.settlement_rpc',true),'');
  perform pg_catalog.set_config('vf.settlement_rpc','settlement_atomic',true);
  update public.payout_settlement_attempts set status='failed',failure_reason=btrim(p_reason),updated_at=now()
    where id=p_settlement_id returning * into a;
  perform pg_catalog.set_config('vf.settlement_rpc',attempt_marker,true);
  marker:=coalesce(current_setting('vf.financial_rpc',true),'');
  perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
  update public.expenses set status='failed' where id=e.id returning * into e;
  perform pg_catalog.set_config('vf.financial_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,e.id,'failed','founder',p_token_hash,jsonb_build_object('reason',btrim(p_reason)));
  insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail)
    values(null,'founder','Expenses','Expense settlement failed',e.id::text,e.id::text,'Payment attempt failed; retry requires a new idempotency key');
  return to_jsonb(a);
end
$fail$;

create or replace function public.vf_founder_settlement_dashboard(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path=''
as $dashboard$
declare result jsonb;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  select jsonb_build_object(
    'snapshot_at',now(),
    'donations_received',coalesce((select sum(coalesce(gross_amount,amount)) from public.donations where status='verified'),0),
    'donations_verified',coalesce((select count(*) from public.donations where status='verified'),0),
    'funds_allocated',coalesce((select sum(amount) from public.donations where status='verified'),0),
    'expenses_approved',coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid')),0),
    'expenses_paid',coalesce((select sum(amount) from public.expenses where status='paid'),0),
    'remaining_available_balance',
      coalesce((select sum(amount) from public.donations where status='verified'),0)
      -coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid')),0),
    'approved_unpaid',coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from public.expenses e where e.status='approved'),'[]'::jsonb),
    'processing',coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from public.expenses e where e.status='processing'),'[]'::jsonb),
    'failed',coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from public.expenses e where e.status='failed'),'[]'::jsonb),
    'settlements',coalesce((select jsonb_agg(jsonb_build_object('attempt',to_jsonb(a),'events',
       coalesce((select jsonb_agg(to_jsonb(ev) order by ev.created_at,ev.id) from public.payout_settlement_events ev where ev.settlement_id=a.id),'[]'::jsonb))
       order by a.created_at desc) from public.payout_settlement_attempts a),'[]'::jsonb)
  ) into result;
  return result;
end
$dashboard$;

revoke all on function public.vf_expense_settlement_evidence_atomic(text,uuid,text,text,text,bigint),
 public.vf_expense_settlement_verify_atomic(text,uuid,text,text),
 public.vf_expense_settlement_fail_atomic(text,uuid,text),
 public.vf_founder_settlement_dashboard(text) from public,anon,authenticated;
grant execute on function public.vf_expense_settlement_evidence_atomic(text,uuid,text,text,text,bigint),
 public.vf_expense_settlement_verify_atomic(text,uuid,text,text),
 public.vf_expense_settlement_fail_atomic(text,uuid,text),
 public.vf_founder_settlement_dashboard(text) to service_role;

commit;

     or p_mime is null or p_mime not in ('application/pdf','image/jpeg','image/png')
     or p_size is null or p_size not between 1 and 5242880
  then raise exception 'Invalid settlement evidence metadata' using errcode='22023'; end if;
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  if p_object_path is null
     or p_object_path <> a.expense_id::text||'/'||a.id::text||'/'||p_sha256
     or not exists (
       select 1 from storage.objects o
       where o.bucket_id='expense-settlement-evidence' and o.name=p_object_path
     )
  then raise exception 'Evidence object does not belong to this expense and settlement attempt' using errcode='22023'; end if;
  if a.status<>'processing' or a.evidence_path is not null then
    raise exception 'Evidence cannot be replaced or attached to a non-processing attempt' using errcode='22023';
  end if;
  marker:=coalesce(current_setting('vf.settlement_rpc',true),'');
  perform pg_catalog.set_config('vf.settlement_rpc','settlement_atomic',true);
  update public.payout_settlement_attempts set evidence_path=p_object_path,evidence_sha256=p_sha256,
    evidence_mime=p_mime,evidence_size=p_size,uploaded_at=now(),uploaded_by_role='founder',
    uploader_session_hash=p_token_hash,updated_at=now()
    where id=p_settlement_id returning * into a;
  perform pg_catalog.set_config('vf.settlement_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,a.expense_id,'evidence_attached','founder',p_token_hash,
      jsonb_build_object('sha256',p_sha256,'mime',p_mime,'size',p_size));
  return to_jsonb(a);
end
$evidence$;

create or replace function public.vf_expense_settlement_verify_atomic(
  p_token_hash text,p_settlement_id uuid,p_payout_reference text,p_expected_sha256 text
) returns jsonb
language plpgsql
security definer
set search_path=''
as $verify$
declare a public.payout_settlement_attempts; e public.expenses; normalized text; marker text; attempt_marker text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_payout_reference is null or length(btrim(p_payout_reference)) not between 3 and 160
     or btrim(p_payout_reference) !~ '^[A-Za-z0-9][A-Za-z0-9 ._:/-]{1,159}$'
  then raise exception 'Invalid payout reference' using errcode='22023'; end if;
  normalized:=lower(regexp_replace(btrim(p_payout_reference),'[[:space:]]+','','g'));
  if normalized !~ '^[a-z0-9._:/-]{3,160}$' then raise exception 'Invalid normalized payout reference' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(782601,1);
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  select * into strict e from public.expenses where id=a.expense_id for update;
  if a.status<>'processing' or e.status<>'processing' or a.evidence_path is null
     or a.evidence_sha256 is null or p_expected_sha256 is null
     or p_expected_sha256 !~ '^[0-9a-f]{64}$'
     or a.evidence_sha256 is distinct from p_expected_sha256
     or a.evidence_path <> e.id::text||'/'||a.id::text||'/'||a.evidence_sha256
  then raise exception 'Verified evidence is required before settlement' using errcode='23514'; end if;
  attempt_marker:=coalesce(current_setting('vf.settlement_rpc',true),'');
  perform pg_catalog.set_config('vf.settlement_rpc','settlement_atomic',true);
  update public.payout_settlement_attempts set status='paid',payout_reference=btrim(p_payout_reference),
    normalized_reference=normalized,verified_by_role='founder',verifier_session_hash=p_token_hash,
    verified_at=now(),updated_at=now() where id=p_settlement_id returning * into a;
  perform pg_catalog.set_config('vf.settlement_rpc',attempt_marker,true);
  marker:=coalesce(current_setting('vf.financial_rpc',true),'');
  perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
  update public.expenses set status='paid',payout_reference=btrim(p_payout_reference) where id=e.id returning * into e;
  perform pg_catalog.set_config('vf.financial_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,e.id,'settled','founder',p_token_hash,jsonb_build_object('reference_normalized',normalized,'evidence_sha256',a.evidence_sha256));
  insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail)
    values(null,'founder','Expenses','Expense paid / settled',e.id::text,e.id::text,
      'Settlement verified with independent evidence; payout reference retained in settlement ledger');
  return to_jsonb(a);
end
$verify$;

create or replace function public.vf_expense_settlement_fail_atomic(
  p_token_hash text,p_settlement_id uuid,p_reason text
) returns jsonb
language plpgsql
security definer
set search_path=''
as $fail$
declare a public.payout_settlement_attempts; e public.expenses; marker text; attempt_marker text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_reason is null or length(btrim(p_reason)) not between 3 and 500
  then raise exception 'A payment failure reason is required' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(782601,1);
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  select * into strict e from public.expenses where id=a.expense_id for update;
  if a.status<>'processing' or e.status<>'processing' then raise exception 'Only processing settlements can fail' using errcode='22023'; end if;
  attempt_marker:=coalesce(current_setting('vf.settlement_rpc',true),'');
  perform pg_catalog.set_config('vf.settlement_rpc','settlement_atomic',true);
  update public.payout_settlement_attempts set status='failed',failure_reason=btrim(p_reason),updated_at=now()
    where id=p_settlement_id returning * into a;
  perform pg_catalog.set_config('vf.settlement_rpc',attempt_marker,true);
  marker:=coalesce(current_setting('vf.financial_rpc',true),'');
  perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
  update public.expenses set status='failed' where id=e.id returning * into e;
  perform pg_catalog.set_config('vf.financial_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,e.id,'failed','founder',p_token_hash,jsonb_build_object('reason',btrim(p_reason)));
  insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail)
    values(null,'founder','Expenses','Expense settlement failed',e.id::text,e.id::text,'Payment attempt failed; retry requires a new idempotency key');
  return to_jsonb(a);
end
$fail$;

create or replace function public.vf_founder_settlement_dashboard(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path=''
as $dashboard$
declare result jsonb;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  select jsonb_build_object(
    'snapshot_at',now(),
    'donations_received',coalesce((select sum(coalesce(gross_amount,amount)) from public.donations where status='verified'),0),
    'donations_verified',coalesce((select count(*) from public.donations where status='verified'),0),
    'funds_allocated',coalesce((select sum(amount) from public.donations where status='verified'),0),
    'expenses_approved',coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid')),0),
    'expenses_paid',coalesce((select sum(amount) from public.expenses where status='paid'),0),
    'remaining_available_balance',
      coalesce((select sum(amount) from public.donations where status='verified'),0)
      -coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid')),0),
    'approved_unpaid',coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from public.expenses e where e.status='approved'),'[]'::jsonb),
    'processing',coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from public.expenses e where e.status='processing'),'[]'::jsonb),
    'failed',coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from public.expenses e where e.status='failed'),'[]'::jsonb),
    'settlements',coalesce((select jsonb_agg(jsonb_build_object('attempt',to_jsonb(a),'events',
       coalesce((select jsonb_agg(to_jsonb(ev) order by ev.created_at,ev.id) from public.payout_settlement_events ev where ev.settlement_id=a.id),'[]'::jsonb))
       order by a.created_at desc) from public.payout_settlement_attempts a),'[]'::jsonb)
  ) into result;
  return result;
end
$dashboard$;

revoke all on function public.vf_expense_settlement_evidence_atomic(text,uuid,text,text,text,bigint),
 public.vf_expense_settlement_verify_atomic(text,uuid,text,text),
 public.vf_expense_settlement_fail_atomic(text,uuid,text),
 public.vf_founder_settlement_dashboard(text) from public,anon,authenticated;
grant execute on function public.vf_expense_settlement_evidence_atomic(text,uuid,text,text,text,bigint),
 public.vf_expense_settlement_verify_atomic(text,uuid,text,text),
 public.vf_expense_settlement_fail_atomic(text,uuid,text),
 public.vf_founder_settlement_dashboard(text) to service_role;

commit;
