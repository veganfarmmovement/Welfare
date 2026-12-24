-- Directive 036 candidate: private, evidence-backed expense settlement.
-- Apply only to disposable PostgreSQL during CI. Never run against hosted Welfare
-- without a separately authorized migration and schema review.
begin;

do $status$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid='public.expenses'::regclass and contype='c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.expenses drop constraint %I',c.conname);
  end loop;
end
$status$;

alter table public.expenses
  add constraint vf_expenses_directive036_status_check
  check (status in ('pending','approved','processing','paid','failed','rejected','reversed'));

alter table public.expenses add column if not exists payout_reference text;
drop index if exists public.vf_expenses_settled_payout_reference_unique;
create unique index vf_expenses_settled_payout_reference_unique
  on public.expenses(lower(regexp_replace(btrim(payout_reference),'\\s+','','g')))
  where payout_reference is not null and btrim(payout_reference)<>'' and status='paid';

-- Update the shared available-balance calculation: approved, processing and paid
-- payments remain allocated; a failed payment releases its reservation.
create or replace function public.vf_review_expense_atomic(p_token_hash text,p_id uuid,p_status text)
returns jsonb language plpgsql security definer set search_path='' as $expense$
declare e public.expenses; balance numeric; previous_marker text;
begin
 if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64} (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id),
  attempt_no integer not null check(attempt_no>0),
  status text not null check(status in ('processing','paid','failed')),
  idempotency_key uuid not null unique,
  payout_reference text,
  normalized_reference text,
  evidence_path text,
  evidence_sha256 text,
  evidence_mime text,
  evidence_size bigint,
  uploaded_at timestamptz,
  verified_by_role text,
  verifier_session_hash text,
  verified_at timestamptz,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(expense_id,attempt_no),
  check(payout_reference is null or (length(btrim(payout_reference)) between 3 and 160)),
  check(normalized_reference is null or normalized_reference ~ '^[a-z0-9._:/-]{3,160}$'),
  check(evidence_sha256 is null or evidence_sha256 ~ '^[0-9a-f]{64}$'),
  check(evidence_mime is null or evidence_mime in ('application/pdf','image/jpeg','image/png')),
  check(evidence_size is null or evidence_size between 1 and 5242880),
  check(status<>'paid' or (
    payout_reference is not null and normalized_reference is not null
    and evidence_path is not null and evidence_sha256 is not null
    and evidence_mime is not null and evidence_size is not null
    and uploaded_at is not null and verified_by_role='founder'
    and verifier_session_hash ~ '^[0-9a-f]{64}$' and verified_at is not null
  ))
);
create unique index if not exists vf_payout_settlement_reference_unique
  on public.payout_settlement_attempts(normalized_reference)
  where normalized_reference is not null;
create unique index if not exists vf_payout_one_processing_attempt_per_expense
  on public.payout_settlement_attempts(expense_id) where status='processing';
create index if not exists vf_payout_attempts_expense_history
  on public.payout_settlement_attempts(expense_id,attempt_no desc);

create table if not exists public.payout_settlement_events (
  id bigint generated always as identity primary key,
  settlement_id uuid not null references public.payout_settlement_attempts(id),
  expense_id uuid not null references public.expenses(id),
  event_type text not null check(event_type in ('processing_started','evidence_attached','settled','failed','retry_started')),
  actor_role text not null check(actor_role='founder'),
  actor_session_hash text not null check(actor_session_hash ~ '^[0-9a-f]{64}$'),
  event_detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists vf_payout_events_expense_history
  on public.payout_settlement_events(expense_id,created_at desc,id desc);

create or replace function private.vf_reject_settlement_event_mutation()
returns trigger language plpgsql security invoker set search_path='' as $event$
begin
  raise exception 'Settlement history is immutable' using errcode='42501';
end
$event$;
revoke all on function private.vf_reject_settlement_event_mutation() from public,anon,authenticated,service_role;
drop trigger if exists vf_payout_events_immutable on public.payout_settlement_events;
create trigger vf_payout_events_immutable before update or delete on public.payout_settlement_events
for each row execute function private.vf_reject_settlement_event_mutation();

alter table public.payout_settlement_attempts enable row level security;
alter table public.payout_settlement_events enable row level security;
revoke all on public.payout_settlement_attempts,public.payout_settlement_events from public,anon,authenticated;
grant select on public.payout_settlement_attempts to service_role;
revoke all on public.payout_settlement_events from public,anon,authenticated,service_role;

-- Private evidence bucket. Only the service-role Edge Function can read/write it;
-- no anonymous or authenticated client policy is created.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('expense-settlement-evidence','expense-settlement-evidence',false,5242880,
       array['application/pdf','image/jpeg','image/png']::text[])
on conflict(id) do update set public=false,file_size_limit=5242880,
  allowed_mime_types=array['application/pdf','image/jpeg','image/png']::text[];

drop policy if exists vf_settlement_evidence_client_deny on storage.objects;
create policy vf_settlement_evidence_client_deny on storage.objects
for all to anon,authenticated
using (bucket_id='expense-settlement-evidence' and false)
with check (bucket_id='expense-settlement-evidence' and false);

create or replace function public.vf_expense_settlement_start_atomic(
  p_token_hash text,p_expense_id uuid,p_idempotency_key uuid
) returns jsonb language plpgsql security definer set search_path='' as $start$
declare e public.expenses; a public.payout_settlement_attempts; n integer; balance numeric; marker text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_idempotency_key is null then raise exception 'Idempotency key required' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(782601,1);
  select * into strict e from public.expenses where id=p_expense_id for update;
  select * into a from public.payout_settlement_attempts where idempotency_key=p_idempotency_key;
  if found then
    if a.expense_id<>p_expense_id then raise exception 'Idempotency key belongs to another expense' using errcode='23505'; end if;
    return to_jsonb(a);
  end if;
  if e.status not in ('approved','failed') then raise exception 'Only approved or failed expenses can enter processing' using errcode='22023'; end if;
  if e.status='failed' then
    select coalesce((select sum(amount) from public.donations where status='verified'),0)
      -coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid')),0)
      into balance;
    if e.amount>balance then raise exception 'Insufficient available balance for settlement retry' using errcode='23514'; end if;
  end if;
  select coalesce(max(attempt_no),0)+1 into n from public.payout_settlement_attempts where expense_id=p_expense_id;
  insert into public.payout_settlement_attempts(expense_id,attempt_no,status,idempotency_key)
    values(p_expense_id,n,'processing',p_idempotency_key) returning * into a;
  marker:=coalesce(current_setting('vf.financial_rpc',true),'');
  perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
  update public.expenses set status='processing' where id=p_expense_id returning * into e;
  perform pg_catalog.set_config('vf.financial_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,p_expense_id,case when n=1 then 'processing_started' else 'retry_started' end,'founder',p_token_hash,jsonb_build_object('attempt_no',n));
  return to_jsonb(a);
end
$start$;

create or replace function public.vf_expense_settlement_evidence_atomic(
  p_token_hash text,p_settlement_id uuid,p_object_path text,p_sha256 text,p_mime text,p_size bigint
) returns jsonb language plpgsql security definer set search_path='' as $evidence$
declare a public.payout_settlement_attempts;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_object_path is null or p_object_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f]{64}$'
     or p_sha256 !~ '^[0-9a-f]{64}$'
     or p_mime not in ('application/pdf','image/jpeg','image/png')
     or p_size not between 1 and 5242880
  then raise exception 'Invalid settlement evidence metadata' using errcode='22023'; end if;
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  if a.status<>'processing' or a.evidence_path is not null then
    raise exception 'Evidence cannot be replaced or attached to a non-processing attempt' using errcode='22023';
  end if;
  update public.payout_settlement_attempts set evidence_path=p_object_path,evidence_sha256=p_sha256,
    evidence_mime=p_mime,evidence_size=p_size,uploaded_at=now(),updated_at=now()
    where id=p_settlement_id returning * into a;
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,a.expense_id,'evidence_attached','founder',p_token_hash,
      jsonb_build_object('sha256',p_sha256,'mime',p_mime,'size',p_size));
  return to_jsonb(a);
end
$evidence$;

create or replace function public.vf_expense_settlement_verify_atomic(
  p_token_hash text,p_settlement_id uuid,p_payout_reference text,p_expected_sha256 text
) returns jsonb language plpgsql security definer set search_path='' as $verify$
declare a public.payout_settlement_attempts; e public.expenses; normalized text; marker text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_payout_reference is null or length(btrim(p_payout_reference)) not between 3 and 160
     or p_payout_reference !~ '^[A-Za-z0-9][A-Za-z0-9 ._:/-]{1,159}$'
  then raise exception 'Invalid payout reference' using errcode='22023'; end if;
  normalized:=lower(regexp_replace(btrim(p_payout_reference),'\s+','','g'));
  if normalized !~ '^[a-z0-9._:/-]{3,160}$' then raise exception 'Invalid normalized payout reference' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(782601,1);
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  select * into strict e from public.expenses where id=a.expense_id for update;
  if a.status<>'processing' or e.status<>'processing' or a.evidence_path is null
     or a.evidence_sha256 is null or p_expected_sha256 is null or p_expected_sha256 !~ '^[0-9a-f]{64}
  then raise exception 'Verified evidence is required before settlement' using errcode='23514'; end if;
  update public.payout_settlement_attempts set status='paid',payout_reference=btrim(p_payout_reference),
    normalized_reference=normalized,verified_by_role='founder',verifier_session_hash=p_token_hash,
    verified_at=now(),updated_at=now() where id=p_settlement_id returning * into a;
  marker:=coalesce(current_setting('vf.financial_rpc',true),'');
  perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
  update public.expenses set status='paid',payout_reference=btrim(p_payout_reference) where id=e.id returning * into e;
  perform pg_catalog.set_config('vf.financial_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,e.id,'settled','founder',p_token_hash,jsonb_build_object('reference_normalized',normalized,'evidence_sha256',a.evidence_sha256));
  insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail)
    values(null,'founder','Expenses','Expense paid / settled',e.id::text,e.id::text,
      'Settlement verified with independent evidence; reference fingerprint='||left(encode(extensions.digest(normalized,'sha256'),'hex'),16));
  return to_jsonb(a);
end
$verify$;

create or replace function public.vf_expense_settlement_fail_atomic(
  p_token_hash text,p_settlement_id uuid,p_reason text
) returns jsonb language plpgsql security definer set search_path='' as $fail$
declare a public.payout_settlement_attempts; e public.expenses; marker text;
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
  update public.payout_settlement_attempts set status='failed',failure_reason=btrim(p_reason),updated_at=now()
    where id=p_settlement_id returning * into a;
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
returns jsonb language plpgsql security definer set search_path='' as $dashboard$
declare result jsonb;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  select jsonb_build_object(
    'snapshot_at',now(),
    'donations_received',coalesce((select sum(coalesce(gross_amount,amount)) from public.donations where status in ('pending','verified')),0),
    'donations_verified',coalesce((select sum(coalesce(gross_amount,amount)) from public.donations where status='verified'),0),
    'funds_allocated',coalesce((select sum(amount) from public.donations where status='verified'),0),
    'expenses_approved',coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid')),0),
    'expenses_paid',coalesce((select sum(amount) from public.expenses where status='paid'),0),
    'remaining_available_balance',
      coalesce((select sum(amount) from public.donations where status='verified'),0)
      -coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid','failed')),0),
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

revoke all on function public.vf_expense_settlement_start_atomic(text,uuid,uuid),
 public.vf_expense_settlement_evidence_atomic(text,uuid,text,text,text,bigint),
 public.vf_expense_settlement_verify_atomic(text,uuid,text,text),
 public.vf_expense_settlement_fail_atomic(text,uuid,text),
 public.vf_founder_settlement_dashboard(text) from public,anon,authenticated;
grant execute on function public.vf_expense_settlement_start_atomic(text,uuid,uuid),
 public.vf_expense_settlement_evidence_atomic(text,uuid,text,text,text,bigint),
 public.vf_expense_settlement_verify_atomic(text,uuid,text,text),
 public.vf_expense_settlement_fail_atomic(text,uuid,text),
 public.vf_founder_settlement_dashboard(text) to service_role;

commit;
 or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false) then raise exception 'Founder session expired' using errcode='42501'; end if;
 if p_status is null or p_status not in ('approved','rejected','reversed') then raise exception 'Invalid expense transition' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(782601,1);
 select * into strict e from public.expenses where id=p_id for update;
 if e.status=p_status then return to_jsonb(e); end if;
 if not coalesce((e.status='pending' and p_status in ('approved','rejected')) or (e.status='approved' and p_status='reversed'),false) then raise exception 'Invalid expense transition' using errcode='22023'; end if;
 if p_status='approved' then
   select coalesce((select sum(amount) from public.donations where status='verified'),0)
     -coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid','failed')),0)
     into balance;
   if e.amount>balance then raise exception 'Insufficient available balance' using errcode='23514'; end if;
 end if;
 previous_marker:=coalesce(current_setting('vf.financial_rpc',true),'');
 perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
 update public.expenses set status=p_status where id=p_id returning * into e;
 perform pg_catalog.set_config('vf.financial_rpc',previous_marker,true);
 insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail)
 values(null,'founder','Expenses','Expense '||p_status,p_id::text,p_id::text,'Atomic Founder review');
 return to_jsonb(e);
end;
$expense$;

create or replace function public.vf_review_donation_atomic(p_token_hash text,p_id uuid,p_status text)
returns jsonb language plpgsql security definer set search_path='' as $donation$
declare d public.donations; target_case uuid; target_grant uuid; previous_marker text;
begin
 if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64} (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id),
  attempt_no integer not null check(attempt_no>0),
  status text not null check(status in ('processing','paid','failed')),
  idempotency_key uuid not null unique,
  payout_reference text,
  normalized_reference text,
  evidence_path text,
  evidence_sha256 text,
  evidence_mime text,
  evidence_size bigint,
  uploaded_at timestamptz,
  verified_by_role text,
  verifier_session_hash text,
  verified_at timestamptz,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(expense_id,attempt_no),
  check(payout_reference is null or (length(btrim(payout_reference)) between 3 and 160)),
  check(normalized_reference is null or normalized_reference ~ '^[a-z0-9._:/-]{3,160}$'),
  check(evidence_sha256 is null or evidence_sha256 ~ '^[0-9a-f]{64}$'),
  check(evidence_mime is null or evidence_mime in ('application/pdf','image/jpeg','image/png')),
  check(evidence_size is null or evidence_size between 1 and 5242880),
  check(status<>'paid' or (
    payout_reference is not null and normalized_reference is not null
    and evidence_path is not null and evidence_sha256 is not null
    and evidence_mime is not null and evidence_size is not null
    and uploaded_at is not null and verified_by_role='founder'
    and verifier_session_hash ~ '^[0-9a-f]{64}$' and verified_at is not null
  ))
);
create unique index if not exists vf_payout_settlement_reference_unique
  on public.payout_settlement_attempts(normalized_reference)
  where normalized_reference is not null;
create unique index if not exists vf_payout_one_processing_attempt_per_expense
  on public.payout_settlement_attempts(expense_id) where status='processing';
create index if not exists vf_payout_attempts_expense_history
  on public.payout_settlement_attempts(expense_id,attempt_no desc);

create table if not exists public.payout_settlement_events (
  id bigint generated always as identity primary key,
  settlement_id uuid not null references public.payout_settlement_attempts(id),
  expense_id uuid not null references public.expenses(id),
  event_type text not null check(event_type in ('processing_started','evidence_attached','settled','failed','retry_started')),
  actor_role text not null check(actor_role='founder'),
  actor_session_hash text not null check(actor_session_hash ~ '^[0-9a-f]{64}$'),
  event_detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists vf_payout_events_expense_history
  on public.payout_settlement_events(expense_id,created_at desc,id desc);

create or replace function private.vf_reject_settlement_event_mutation()
returns trigger language plpgsql security invoker set search_path='' as $event$
begin
  raise exception 'Settlement history is immutable' using errcode='42501';
end
$event$;
revoke all on function private.vf_reject_settlement_event_mutation() from public,anon,authenticated,service_role;
drop trigger if exists vf_payout_events_immutable on public.payout_settlement_events;
create trigger vf_payout_events_immutable before update or delete on public.payout_settlement_events
for each row execute function private.vf_reject_settlement_event_mutation();

alter table public.payout_settlement_attempts enable row level security;
alter table public.payout_settlement_events enable row level security;
revoke all on public.payout_settlement_attempts,public.payout_settlement_events from public,anon,authenticated;
grant select,insert,update on public.payout_settlement_attempts to service_role;
grant select,insert on public.payout_settlement_events to service_role;
revoke update,delete on public.payout_settlement_events from service_role;

-- Private evidence bucket. Only the service-role Edge Function can read/write it;
-- no anonymous or authenticated client policy is created.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('expense-settlement-evidence','expense-settlement-evidence',false,5242880,
       array['application/pdf','image/jpeg','image/png']::text[])
on conflict(id) do update set public=false,file_size_limit=5242880,
  allowed_mime_types=array['application/pdf','image/jpeg','image/png']::text[];

drop policy if exists vf_settlement_evidence_client_deny on storage.objects;
create policy vf_settlement_evidence_client_deny on storage.objects
for all to anon,authenticated
using (bucket_id='expense-settlement-evidence' and false)
with check (bucket_id='expense-settlement-evidence' and false);

create or replace function public.vf_expense_settlement_start_atomic(
  p_token_hash text,p_expense_id uuid,p_idempotency_key uuid
) returns jsonb language plpgsql security definer set search_path='' as $start$
declare e public.expenses; a public.payout_settlement_attempts; n integer; marker text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_idempotency_key is null then raise exception 'Idempotency key required' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(782601,1);
  select * into strict e from public.expenses where id=p_expense_id for update;
  select * into a from public.payout_settlement_attempts where idempotency_key=p_idempotency_key;
  if found then
    if a.expense_id<>p_expense_id then raise exception 'Idempotency key belongs to another expense' using errcode='23505'; end if;
    return to_jsonb(a);
  end if;
  if e.status not in ('approved','failed') then raise exception 'Only approved or failed expenses can enter processing' using errcode='22023'; end if;
  select coalesce(max(attempt_no),0)+1 into n from public.payout_settlement_attempts where expense_id=p_expense_id;
  insert into public.payout_settlement_attempts(expense_id,attempt_no,status,idempotency_key)
    values(p_expense_id,n,'processing',p_idempotency_key) returning * into a;
  marker:=coalesce(current_setting('vf.financial_rpc',true),'');
  perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
  update public.expenses set status='processing' where id=p_expense_id returning * into e;
  perform pg_catalog.set_config('vf.financial_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,p_expense_id,case when n=1 then 'processing_started' else 'retry_started' end,'founder',p_token_hash,jsonb_build_object('attempt_no',n));
  return to_jsonb(a);
end
$start$;

create or replace function public.vf_expense_settlement_evidence_atomic(
  p_token_hash text,p_settlement_id uuid,p_object_path text,p_sha256 text,p_mime text,p_size bigint
) returns jsonb language plpgsql security definer set search_path='' as $evidence$
declare a public.payout_settlement_attempts;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_object_path is null or p_object_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f]{64}$'
     or p_sha256 !~ '^[0-9a-f]{64}$'
     or p_mime not in ('application/pdf','image/jpeg','image/png')
     or p_size not between 1 and 5242880
  then raise exception 'Invalid settlement evidence metadata' using errcode='22023'; end if;
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  if a.status<>'processing' or a.evidence_path is not null then
    raise exception 'Evidence cannot be replaced or attached to a non-processing attempt' using errcode='22023';
  end if;
  update public.payout_settlement_attempts set evidence_path=p_object_path,evidence_sha256=p_sha256,
    evidence_mime=p_mime,evidence_size=p_size,uploaded_at=now(),updated_at=now()
    where id=p_settlement_id returning * into a;
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,a.expense_id,'evidence_attached','founder',p_token_hash,
      jsonb_build_object('sha256',p_sha256,'mime',p_mime,'size',p_size));
  return to_jsonb(a);
end
$evidence$;

create or replace function public.vf_expense_settlement_verify_atomic(
  p_token_hash text,p_settlement_id uuid,p_payout_reference text,p_expected_sha256 text
) returns jsonb language plpgsql security definer set search_path='' as $verify$
declare a public.payout_settlement_attempts; e public.expenses; normalized text; marker text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_payout_reference is null or length(btrim(p_payout_reference)) not between 3 and 160
     or p_payout_reference !~ '^[A-Za-z0-9][A-Za-z0-9 ._:/-]{1,159}$'
  then raise exception 'Invalid payout reference' using errcode='22023'; end if;
  normalized:=lower(regexp_replace(btrim(p_payout_reference),'\s+','','g'));
  if normalized !~ '^[a-z0-9._:/-]{3,160}$' then raise exception 'Invalid normalized payout reference' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(782601,1);
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  select * into strict e from public.expenses where id=a.expense_id for update;
  if a.status<>'processing' or e.status<>'processing' or a.evidence_path is null
     or a.evidence_sha256 is null or a.evidence_sha256<>p_expected_sha256
  then raise exception 'Verified evidence is required before settlement' using errcode='23514'; end if;
  update public.payout_settlement_attempts set status='paid',payout_reference=btrim(p_payout_reference),
    normalized_reference=normalized,verified_by_role='founder',verifier_session_hash=p_token_hash,
    verified_at=now(),updated_at=now() where id=p_settlement_id returning * into a;
  marker:=coalesce(current_setting('vf.financial_rpc',true),'');
  perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
  update public.expenses set status='paid',payout_reference=btrim(p_payout_reference) where id=e.id returning * into e;
  perform pg_catalog.set_config('vf.financial_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,e.id,'settled','founder',p_token_hash,jsonb_build_object('reference_normalized',normalized,'evidence_sha256',a.evidence_sha256));
  insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail)
    values(null,'founder','Expenses','Expense paid / settled',e.id::text,e.id::text,
      'Settlement verified with independent evidence; reference fingerprint='||left(encode(extensions.digest(normalized,'sha256'),'hex'),16));
  return to_jsonb(a);
end
$verify$;

create or replace function public.vf_expense_settlement_fail_atomic(
  p_token_hash text,p_settlement_id uuid,p_reason text
) returns jsonb language plpgsql security definer set search_path='' as $fail$
declare a public.payout_settlement_attempts; e public.expenses; marker text;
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
  update public.payout_settlement_attempts set status='failed',failure_reason=btrim(p_reason),updated_at=now()
    where id=p_settlement_id returning * into a;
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
returns jsonb language plpgsql security definer set search_path='' as $dashboard$
declare result jsonb;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  select jsonb_build_object(
    'donations_received',coalesce((select sum(coalesce(gross_amount,amount)) from public.donations),0),
    'donations_verified',coalesce((select sum(coalesce(gross_amount,amount)) from public.donations where status='verified'),0),
    'funds_allocated',coalesce((select sum(amount) from public.donations where status='verified'),0),
    'expenses_approved',coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid','failed')),0),
    'expenses_paid',coalesce((select sum(amount) from public.expenses where status='paid'),0),
    'remaining_available_balance',
      coalesce((select sum(amount) from public.donations where status='verified'),0)
      -coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid','failed')),0),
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

revoke all on function public.vf_expense_settlement_start_atomic(text,uuid,uuid),
 public.vf_expense_settlement_evidence_atomic(text,uuid,text,text,text,bigint),
 public.vf_expense_settlement_verify_atomic(text,uuid,text,text),
 public.vf_expense_settlement_fail_atomic(text,uuid,text),
 public.vf_founder_settlement_dashboard(text) from public,anon,authenticated;
grant execute on function public.vf_expense_settlement_start_atomic(text,uuid,uuid),
 public.vf_expense_settlement_evidence_atomic(text,uuid,text,text,text,bigint),
 public.vf_expense_settlement_verify_atomic(text,uuid,text,text),
 public.vf_expense_settlement_fail_atomic(text,uuid,text),
 public.vf_founder_settlement_dashboard(text) to service_role;

commit;
 or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false) then raise exception 'Founder session expired' using errcode='42501'; end if;
 if p_status is null or p_status not in ('verified','rejected','reversed') then raise exception 'Invalid donation transition' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(782601,1);
 select * into strict d from public.donations where id=p_id for update;
 if d.status=p_status then return to_jsonb(d); end if;
 if not coalesce(((d.status='pending' and p_status in ('verified','rejected')) or (d.status='verified' and p_status='reversed')),false) then raise exception 'Invalid donation transition' using errcode='22023'; end if;
 if p_status='reversed' then
   if (select coalesce(sum(amount),0) from public.expenses where status in ('approved','processing','paid','failed'))
      > (select coalesce(sum(amount),0) from public.donations where status='verified')-d.amount
   then raise exception 'Donation reversal would exceed available funds' using errcode='23514'; end if;
 end if;
 previous_marker:=coalesce(current_setting('vf.financial_rpc',true),'');
 perform pg_catalog.set_config('vf.financial_rpc','donation_atomic',true);
 if p_status='verified' then
   target_case:=d.case_id; target_grant:=d.fund_grant_application_id;
   if target_case is null and target_grant is null and nullif(d.target_label,'') is not null then
     select id into target_case from public.rescue_cases where case_code=d.target_label and publication='published';
     if target_case is null then select id into target_grant from public.fund_grant_applications where reference_code=d.target_label and status in ('approved','assistance_provided'); end if;
   end if;
   if target_case is not null and target_grant is not null then raise exception 'Ambiguous allocation'; end if;
   update public.donations set status=p_status,case_id=target_case,fund_grant_application_id=target_grant,verified_at=now() where id=p_id returning * into d;
 else
   update public.donations set status=p_status where id=p_id returning * into d;
 end if;
 perform pg_catalog.set_config('vf.financial_rpc',previous_marker,true);
 insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail)
 values(null,'founder','Donations','Donation '||p_status,p_id::text,p_id::text,'Atomic Founder review');
 return to_jsonb(d);
end;
$donation$;

create table if not exists public.payout_settlement_attempts (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id),
  attempt_no integer not null check(attempt_no>0),
  status text not null check(status in ('processing','paid','failed')),
  idempotency_key uuid not null unique,
  payout_reference text,
  normalized_reference text,
  evidence_path text,
  evidence_sha256 text,
  evidence_mime text,
  evidence_size bigint,
  uploaded_at timestamptz,
  verified_by_role text,
  verifier_session_hash text,
  verified_at timestamptz,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(expense_id,attempt_no),
  check(payout_reference is null or (length(btrim(payout_reference)) between 3 and 160)),
  check(normalized_reference is null or normalized_reference ~ '^[a-z0-9._:/-]{3,160}$'),
  check(evidence_sha256 is null or evidence_sha256 ~ '^[0-9a-f]{64}$'),
  check(evidence_mime is null or evidence_mime in ('application/pdf','image/jpeg','image/png')),
  check(evidence_size is null or evidence_size between 1 and 5242880),
  check(status<>'paid' or (
    payout_reference is not null and normalized_reference is not null
    and evidence_path is not null and evidence_sha256 is not null
    and evidence_mime is not null and evidence_size is not null
    and uploaded_at is not null and verified_by_role='founder'
    and verifier_session_hash ~ '^[0-9a-f]{64}$' and verified_at is not null
  ))
);
create unique index if not exists vf_payout_settlement_reference_unique
  on public.payout_settlement_attempts(normalized_reference)
  where normalized_reference is not null;
create unique index if not exists vf_payout_one_processing_attempt_per_expense
  on public.payout_settlement_attempts(expense_id) where status='processing';
create index if not exists vf_payout_attempts_expense_history
  on public.payout_settlement_attempts(expense_id,attempt_no desc);

create table if not exists public.payout_settlement_events (
  id bigint generated always as identity primary key,
  settlement_id uuid not null references public.payout_settlement_attempts(id),
  expense_id uuid not null references public.expenses(id),
  event_type text not null check(event_type in ('processing_started','evidence_attached','settled','failed','retry_started')),
  actor_role text not null check(actor_role='founder'),
  actor_session_hash text not null check(actor_session_hash ~ '^[0-9a-f]{64}$'),
  event_detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists vf_payout_events_expense_history
  on public.payout_settlement_events(expense_id,created_at desc,id desc);

create or replace function private.vf_reject_settlement_event_mutation()
returns trigger language plpgsql security invoker set search_path='' as $event$
begin
  raise exception 'Settlement history is immutable' using errcode='42501';
end
$event$;
revoke all on function private.vf_reject_settlement_event_mutation() from public,anon,authenticated,service_role;
drop trigger if exists vf_payout_events_immutable on public.payout_settlement_events;
create trigger vf_payout_events_immutable before update or delete on public.payout_settlement_events
for each row execute function private.vf_reject_settlement_event_mutation();

alter table public.payout_settlement_attempts enable row level security;
alter table public.payout_settlement_events enable row level security;
revoke all on public.payout_settlement_attempts,public.payout_settlement_events from public,anon,authenticated;
grant select,insert,update on public.payout_settlement_attempts to service_role;
grant select,insert on public.payout_settlement_events to service_role;
revoke update,delete on public.payout_settlement_events from service_role;

-- Private evidence bucket. Only the service-role Edge Function can read/write it;
-- no anonymous or authenticated client policy is created.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('expense-settlement-evidence','expense-settlement-evidence',false,5242880,
       array['application/pdf','image/jpeg','image/png']::text[])
on conflict(id) do update set public=false,file_size_limit=5242880,
  allowed_mime_types=array['application/pdf','image/jpeg','image/png']::text[];

drop policy if exists vf_settlement_evidence_client_deny on storage.objects;
create policy vf_settlement_evidence_client_deny on storage.objects
for all to anon,authenticated
using (bucket_id='expense-settlement-evidence' and false)
with check (bucket_id='expense-settlement-evidence' and false);

create or replace function public.vf_expense_settlement_start_atomic(
  p_token_hash text,p_expense_id uuid,p_idempotency_key uuid
) returns jsonb language plpgsql security definer set search_path='' as $start$
declare e public.expenses; a public.payout_settlement_attempts; n integer; marker text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_idempotency_key is null then raise exception 'Idempotency key required' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(782601,1);
  select * into strict e from public.expenses where id=p_expense_id for update;
  select * into a from public.payout_settlement_attempts where idempotency_key=p_idempotency_key;
  if found then
    if a.expense_id<>p_expense_id then raise exception 'Idempotency key belongs to another expense' using errcode='23505'; end if;
    return to_jsonb(a);
  end if;
  if e.status not in ('approved','failed') then raise exception 'Only approved or failed expenses can enter processing' using errcode='22023'; end if;
  select coalesce(max(attempt_no),0)+1 into n from public.payout_settlement_attempts where expense_id=p_expense_id;
  insert into public.payout_settlement_attempts(expense_id,attempt_no,status,idempotency_key)
    values(p_expense_id,n,'processing',p_idempotency_key) returning * into a;
  marker:=coalesce(current_setting('vf.financial_rpc',true),'');
  perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
  update public.expenses set status='processing' where id=p_expense_id returning * into e;
  perform pg_catalog.set_config('vf.financial_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,p_expense_id,case when n=1 then 'processing_started' else 'retry_started' end,'founder',p_token_hash,jsonb_build_object('attempt_no',n));
  return to_jsonb(a);
end
$start$;

create or replace function public.vf_expense_settlement_evidence_atomic(
  p_token_hash text,p_settlement_id uuid,p_object_path text,p_sha256 text,p_mime text,p_size bigint
) returns jsonb language plpgsql security definer set search_path='' as $evidence$
declare a public.payout_settlement_attempts;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_object_path is null or p_object_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f]{64}$'
     or p_sha256 !~ '^[0-9a-f]{64}$'
     or p_mime not in ('application/pdf','image/jpeg','image/png')
     or p_size not between 1 and 5242880
  then raise exception 'Invalid settlement evidence metadata' using errcode='22023'; end if;
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  if a.status<>'processing' or a.evidence_path is not null then
    raise exception 'Evidence cannot be replaced or attached to a non-processing attempt' using errcode='22023';
  end if;
  update public.payout_settlement_attempts set evidence_path=p_object_path,evidence_sha256=p_sha256,
    evidence_mime=p_mime,evidence_size=p_size,uploaded_at=now(),updated_at=now()
    where id=p_settlement_id returning * into a;
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,a.expense_id,'evidence_attached','founder',p_token_hash,
      jsonb_build_object('sha256',p_sha256,'mime',p_mime,'size',p_size));
  return to_jsonb(a);
end
$evidence$;

create or replace function public.vf_expense_settlement_verify_atomic(
  p_token_hash text,p_settlement_id uuid,p_payout_reference text,p_expected_sha256 text
) returns jsonb language plpgsql security definer set search_path='' as $verify$
declare a public.payout_settlement_attempts; e public.expenses; normalized text; marker text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_payout_reference is null or length(btrim(p_payout_reference)) not between 3 and 160
     or p_payout_reference !~ '^[A-Za-z0-9][A-Za-z0-9 ._:/-]{1,159}$'
  then raise exception 'Invalid payout reference' using errcode='22023'; end if;
  normalized:=lower(regexp_replace(btrim(p_payout_reference),'\s+','','g'));
  if normalized !~ '^[a-z0-9._:/-]{3,160}$' then raise exception 'Invalid normalized payout reference' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(782601,1);
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  select * into strict e from public.expenses where id=a.expense_id for update;
  if a.status<>'processing' or e.status<>'processing' or a.evidence_path is null
     or a.evidence_sha256 is null or a.evidence_sha256<>p_expected_sha256
  then raise exception 'Verified evidence is required before settlement' using errcode='23514'; end if;
  update public.payout_settlement_attempts set status='paid',payout_reference=btrim(p_payout_reference),
    normalized_reference=normalized,verified_by_role='founder',verifier_session_hash=p_token_hash,
    verified_at=now(),updated_at=now() where id=p_settlement_id returning * into a;
  marker:=coalesce(current_setting('vf.financial_rpc',true),'');
  perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
  update public.expenses set status='paid',payout_reference=btrim(p_payout_reference) where id=e.id returning * into e;
  perform pg_catalog.set_config('vf.financial_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,e.id,'settled','founder',p_token_hash,jsonb_build_object('reference_normalized',normalized,'evidence_sha256',a.evidence_sha256));
  insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail)
    values(null,'founder','Expenses','Expense paid / settled',e.id::text,e.id::text,
      'Settlement verified with independent evidence; reference fingerprint='||left(encode(extensions.digest(normalized,'sha256'),'hex'),16));
  return to_jsonb(a);
end
$verify$;

create or replace function public.vf_expense_settlement_fail_atomic(
  p_token_hash text,p_settlement_id uuid,p_reason text
) returns jsonb language plpgsql security definer set search_path='' as $fail$
declare a public.payout_settlement_attempts; e public.expenses; marker text;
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
  update public.payout_settlement_attempts set status='failed',failure_reason=btrim(p_reason),updated_at=now()
    where id=p_settlement_id returning * into a;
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
returns jsonb language plpgsql security definer set search_path='' as $dashboard$
declare result jsonb;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  select jsonb_build_object(
    'donations_received',coalesce((select sum(coalesce(gross_amount,amount)) from public.donations),0),
    'donations_verified',coalesce((select sum(coalesce(gross_amount,amount)) from public.donations where status='verified'),0),
    'funds_allocated',coalesce((select sum(amount) from public.donations where status='verified'),0),
    'expenses_approved',coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid','failed')),0),
    'expenses_paid',coalesce((select sum(amount) from public.expenses where status='paid'),0),
    'remaining_available_balance',
      coalesce((select sum(amount) from public.donations where status='verified'),0)
      -coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid','failed')),0),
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

revoke all on function public.vf_expense_settlement_start_atomic(text,uuid,uuid),
 public.vf_expense_settlement_evidence_atomic(text,uuid,text,text,text,bigint),
 public.vf_expense_settlement_verify_atomic(text,uuid,text,text),
 public.vf_expense_settlement_fail_atomic(text,uuid,text),
 public.vf_founder_settlement_dashboard(text) from public,anon,authenticated;
grant execute on function public.vf_expense_settlement_start_atomic(text,uuid,uuid),
 public.vf_expense_settlement_evidence_atomic(text,uuid,text,text,text,bigint),
 public.vf_expense_settlement_verify_atomic(text,uuid,text,text),
 public.vf_expense_settlement_fail_atomic(text,uuid,text),
 public.vf_founder_settlement_dashboard(text) to service_role;

commit;
 or a.evidence_sha256 is distinct from p_expected_sha256
  then raise exception 'Verified evidence is required before settlement' using errcode='23514'; end if;
  update public.payout_settlement_attempts set status='paid',payout_reference=btrim(p_payout_reference),
    normalized_reference=normalized,verified_by_role='founder',verifier_session_hash=p_token_hash,
    verified_at=now(),updated_at=now() where id=p_settlement_id returning * into a;
  marker:=coalesce(current_setting('vf.financial_rpc',true),'');
  perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
  update public.expenses set status='paid',payout_reference=btrim(p_payout_reference) where id=e.id returning * into e;
  perform pg_catalog.set_config('vf.financial_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,e.id,'settled','founder',p_token_hash,jsonb_build_object('reference_normalized',normalized,'evidence_sha256',a.evidence_sha256));
  insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail)
    values(null,'founder','Expenses','Expense paid / settled',e.id::text,e.id::text,
      'Settlement verified with independent evidence; reference fingerprint='||left(encode(extensions.digest(normalized,'sha256'),'hex'),16));
  return to_jsonb(a);
end
$verify$;

create or replace function public.vf_expense_settlement_fail_atomic(
  p_token_hash text,p_settlement_id uuid,p_reason text
) returns jsonb language plpgsql security definer set search_path='' as $fail$
declare a public.payout_settlement_attempts; e public.expenses; marker text;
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
  update public.payout_settlement_attempts set status='failed',failure_reason=btrim(p_reason),updated_at=now()
    where id=p_settlement_id returning * into a;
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
returns jsonb language plpgsql security definer set search_path='' as $dashboard$
declare result jsonb;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  select jsonb_build_object(
    'snapshot_at',now(),
    'donations_received',coalesce((select sum(coalesce(gross_amount,amount)) from public.donations where status in ('pending','verified')),0),
    'donations_verified',coalesce((select sum(coalesce(gross_amount,amount)) from public.donations where status='verified'),0),
    'funds_allocated',coalesce((select sum(amount) from public.donations where status='verified'),0),
    'expenses_approved',coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid')),0),
    'expenses_paid',coalesce((select sum(amount) from public.expenses where status='paid'),0),
    'remaining_available_balance',
      coalesce((select sum(amount) from public.donations where status='verified'),0)
      -coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid','failed')),0),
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

revoke all on function public.vf_expense_settlement_start_atomic(text,uuid,uuid),
 public.vf_expense_settlement_evidence_atomic(text,uuid,text,text,text,bigint),
 public.vf_expense_settlement_verify_atomic(text,uuid,text,text),
 public.vf_expense_settlement_fail_atomic(text,uuid,text),
 public.vf_founder_settlement_dashboard(text) from public,anon,authenticated;
grant execute on function public.vf_expense_settlement_start_atomic(text,uuid,uuid),
 public.vf_expense_settlement_evidence_atomic(text,uuid,text,text,text,bigint),
 public.vf_expense_settlement_verify_atomic(text,uuid,text,text),
 public.vf_expense_settlement_fail_atomic(text,uuid,text),
 public.vf_founder_settlement_dashboard(text) to service_role;

commit;
 or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false) then raise exception 'Founder session expired' using errcode='42501'; end if;
 if p_status is null or p_status not in ('approved','rejected','reversed') then raise exception 'Invalid expense transition' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(782601,1);
 select * into strict e from public.expenses where id=p_id for update;
 if e.status=p_status then return to_jsonb(e); end if;
 if not coalesce((e.status='pending' and p_status in ('approved','rejected')) or (e.status='approved' and p_status='reversed'),false) then raise exception 'Invalid expense transition' using errcode='22023'; end if;
 if p_status='approved' then
   select coalesce((select sum(amount) from public.donations where status='verified'),0)
     -coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid','failed')),0)
     into balance;
   if e.amount>balance then raise exception 'Insufficient available balance' using errcode='23514'; end if;
 end if;
 previous_marker:=coalesce(current_setting('vf.financial_rpc',true),'');
 perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
 update public.expenses set status=p_status where id=p_id returning * into e;
 perform pg_catalog.set_config('vf.financial_rpc',previous_marker,true);
 insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail)
 values(null,'founder','Expenses','Expense '||p_status,p_id::text,p_id::text,'Atomic Founder review');
 return to_jsonb(e);
end;
$expense$;

create or replace function public.vf_review_donation_atomic(p_token_hash text,p_id uuid,p_status text)
returns jsonb language plpgsql security definer set search_path='' as $donation$
declare d public.donations; target_case uuid; target_grant uuid; previous_marker text;
begin
 if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64} (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id),
  attempt_no integer not null check(attempt_no>0),
  status text not null check(status in ('processing','paid','failed')),
  idempotency_key uuid not null unique,
  payout_reference text,
  normalized_reference text,
  evidence_path text,
  evidence_sha256 text,
  evidence_mime text,
  evidence_size bigint,
  uploaded_at timestamptz,
  verified_by_role text,
  verifier_session_hash text,
  verified_at timestamptz,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(expense_id,attempt_no),
  check(payout_reference is null or (length(btrim(payout_reference)) between 3 and 160)),
  check(normalized_reference is null or normalized_reference ~ '^[a-z0-9._:/-]{3,160}$'),
  check(evidence_sha256 is null or evidence_sha256 ~ '^[0-9a-f]{64}$'),
  check(evidence_mime is null or evidence_mime in ('application/pdf','image/jpeg','image/png')),
  check(evidence_size is null or evidence_size between 1 and 5242880),
  check(status<>'paid' or (
    payout_reference is not null and normalized_reference is not null
    and evidence_path is not null and evidence_sha256 is not null
    and evidence_mime is not null and evidence_size is not null
    and uploaded_at is not null and verified_by_role='founder'
    and verifier_session_hash ~ '^[0-9a-f]{64}$' and verified_at is not null
  ))
);
create unique index if not exists vf_payout_settlement_reference_unique
  on public.payout_settlement_attempts(normalized_reference)
  where normalized_reference is not null;
create unique index if not exists vf_payout_one_processing_attempt_per_expense
  on public.payout_settlement_attempts(expense_id) where status='processing';
create index if not exists vf_payout_attempts_expense_history
  on public.payout_settlement_attempts(expense_id,attempt_no desc);

create table if not exists public.payout_settlement_events (
  id bigint generated always as identity primary key,
  settlement_id uuid not null references public.payout_settlement_attempts(id),
  expense_id uuid not null references public.expenses(id),
  event_type text not null check(event_type in ('processing_started','evidence_attached','settled','failed','retry_started')),
  actor_role text not null check(actor_role='founder'),
  actor_session_hash text not null check(actor_session_hash ~ '^[0-9a-f]{64}$'),
  event_detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists vf_payout_events_expense_history
  on public.payout_settlement_events(expense_id,created_at desc,id desc);

create or replace function private.vf_reject_settlement_event_mutation()
returns trigger language plpgsql security invoker set search_path='' as $event$
begin
  raise exception 'Settlement history is immutable' using errcode='42501';
end
$event$;
revoke all on function private.vf_reject_settlement_event_mutation() from public,anon,authenticated,service_role;
drop trigger if exists vf_payout_events_immutable on public.payout_settlement_events;
create trigger vf_payout_events_immutable before update or delete on public.payout_settlement_events
for each row execute function private.vf_reject_settlement_event_mutation();

alter table public.payout_settlement_attempts enable row level security;
alter table public.payout_settlement_events enable row level security;
revoke all on public.payout_settlement_attempts,public.payout_settlement_events from public,anon,authenticated;
grant select,insert,update on public.payout_settlement_attempts to service_role;
grant select,insert on public.payout_settlement_events to service_role;
revoke update,delete on public.payout_settlement_events from service_role;

-- Private evidence bucket. Only the service-role Edge Function can read/write it;
-- no anonymous or authenticated client policy is created.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('expense-settlement-evidence','expense-settlement-evidence',false,5242880,
       array['application/pdf','image/jpeg','image/png']::text[])
on conflict(id) do update set public=false,file_size_limit=5242880,
  allowed_mime_types=array['application/pdf','image/jpeg','image/png']::text[];

drop policy if exists vf_settlement_evidence_client_deny on storage.objects;
create policy vf_settlement_evidence_client_deny on storage.objects
for all to anon,authenticated
using (bucket_id='expense-settlement-evidence' and false)
with check (bucket_id='expense-settlement-evidence' and false);

create or replace function public.vf_expense_settlement_start_atomic(
  p_token_hash text,p_expense_id uuid,p_idempotency_key uuid
) returns jsonb language plpgsql security definer set search_path='' as $start$
declare e public.expenses; a public.payout_settlement_attempts; n integer; marker text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_idempotency_key is null then raise exception 'Idempotency key required' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(782601,1);
  select * into strict e from public.expenses where id=p_expense_id for update;
  select * into a from public.payout_settlement_attempts where idempotency_key=p_idempotency_key;
  if found then
    if a.expense_id<>p_expense_id then raise exception 'Idempotency key belongs to another expense' using errcode='23505'; end if;
    return to_jsonb(a);
  end if;
  if e.status not in ('approved','failed') then raise exception 'Only approved or failed expenses can enter processing' using errcode='22023'; end if;
  select coalesce(max(attempt_no),0)+1 into n from public.payout_settlement_attempts where expense_id=p_expense_id;
  insert into public.payout_settlement_attempts(expense_id,attempt_no,status,idempotency_key)
    values(p_expense_id,n,'processing',p_idempotency_key) returning * into a;
  marker:=coalesce(current_setting('vf.financial_rpc',true),'');
  perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
  update public.expenses set status='processing' where id=p_expense_id returning * into e;
  perform pg_catalog.set_config('vf.financial_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,p_expense_id,case when n=1 then 'processing_started' else 'retry_started' end,'founder',p_token_hash,jsonb_build_object('attempt_no',n));
  return to_jsonb(a);
end
$start$;

create or replace function public.vf_expense_settlement_evidence_atomic(
  p_token_hash text,p_settlement_id uuid,p_object_path text,p_sha256 text,p_mime text,p_size bigint
) returns jsonb language plpgsql security definer set search_path='' as $evidence$
declare a public.payout_settlement_attempts;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_object_path is null or p_object_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f]{64}$'
     or p_sha256 !~ '^[0-9a-f]{64}$'
     or p_mime not in ('application/pdf','image/jpeg','image/png')
     or p_size not between 1 and 5242880
  then raise exception 'Invalid settlement evidence metadata' using errcode='22023'; end if;
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  if a.status<>'processing' or a.evidence_path is not null then
    raise exception 'Evidence cannot be replaced or attached to a non-processing attempt' using errcode='22023';
  end if;
  update public.payout_settlement_attempts set evidence_path=p_object_path,evidence_sha256=p_sha256,
    evidence_mime=p_mime,evidence_size=p_size,uploaded_at=now(),updated_at=now()
    where id=p_settlement_id returning * into a;
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,a.expense_id,'evidence_attached','founder',p_token_hash,
      jsonb_build_object('sha256',p_sha256,'mime',p_mime,'size',p_size));
  return to_jsonb(a);
end
$evidence$;

create or replace function public.vf_expense_settlement_verify_atomic(
  p_token_hash text,p_settlement_id uuid,p_payout_reference text,p_expected_sha256 text
) returns jsonb language plpgsql security definer set search_path='' as $verify$
declare a public.payout_settlement_attempts; e public.expenses; normalized text; marker text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_payout_reference is null or length(btrim(p_payout_reference)) not between 3 and 160
     or p_payout_reference !~ '^[A-Za-z0-9][A-Za-z0-9 ._:/-]{1,159}$'
  then raise exception 'Invalid payout reference' using errcode='22023'; end if;
  normalized:=lower(regexp_replace(btrim(p_payout_reference),'\s+','','g'));
  if normalized !~ '^[a-z0-9._:/-]{3,160}$' then raise exception 'Invalid normalized payout reference' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(782601,1);
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  select * into strict e from public.expenses where id=a.expense_id for update;
  if a.status<>'processing' or e.status<>'processing' or a.evidence_path is null
     or a.evidence_sha256 is null or a.evidence_sha256<>p_expected_sha256
  then raise exception 'Verified evidence is required before settlement' using errcode='23514'; end if;
  update public.payout_settlement_attempts set status='paid',payout_reference=btrim(p_payout_reference),
    normalized_reference=normalized,verified_by_role='founder',verifier_session_hash=p_token_hash,
    verified_at=now(),updated_at=now() where id=p_settlement_id returning * into a;
  marker:=coalesce(current_setting('vf.financial_rpc',true),'');
  perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
  update public.expenses set status='paid',payout_reference=btrim(p_payout_reference) where id=e.id returning * into e;
  perform pg_catalog.set_config('vf.financial_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,e.id,'settled','founder',p_token_hash,jsonb_build_object('reference_normalized',normalized,'evidence_sha256',a.evidence_sha256));
  insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail)
    values(null,'founder','Expenses','Expense paid / settled',e.id::text,e.id::text,
      'Settlement verified with independent evidence; reference fingerprint='||left(encode(extensions.digest(normalized,'sha256'),'hex'),16));
  return to_jsonb(a);
end
$verify$;

create or replace function public.vf_expense_settlement_fail_atomic(
  p_token_hash text,p_settlement_id uuid,p_reason text
) returns jsonb language plpgsql security definer set search_path='' as $fail$
declare a public.payout_settlement_attempts; e public.expenses; marker text;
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
  update public.payout_settlement_attempts set status='failed',failure_reason=btrim(p_reason),updated_at=now()
    where id=p_settlement_id returning * into a;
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
returns jsonb language plpgsql security definer set search_path='' as $dashboard$
declare result jsonb;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  select jsonb_build_object(
    'donations_received',coalesce((select sum(coalesce(gross_amount,amount)) from public.donations),0),
    'donations_verified',coalesce((select sum(coalesce(gross_amount,amount)) from public.donations where status='verified'),0),
    'funds_allocated',coalesce((select sum(amount) from public.donations where status='verified'),0),
    'expenses_approved',coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid','failed')),0),
    'expenses_paid',coalesce((select sum(amount) from public.expenses where status='paid'),0),
    'remaining_available_balance',
      coalesce((select sum(amount) from public.donations where status='verified'),0)
      -coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid','failed')),0),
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

revoke all on function public.vf_expense_settlement_start_atomic(text,uuid,uuid),
 public.vf_expense_settlement_evidence_atomic(text,uuid,text,text,text,bigint),
 public.vf_expense_settlement_verify_atomic(text,uuid,text,text),
 public.vf_expense_settlement_fail_atomic(text,uuid,text),
 public.vf_founder_settlement_dashboard(text) from public,anon,authenticated;
grant execute on function public.vf_expense_settlement_start_atomic(text,uuid,uuid),
 public.vf_expense_settlement_evidence_atomic(text,uuid,text,text,text,bigint),
 public.vf_expense_settlement_verify_atomic(text,uuid,text,text),
 public.vf_expense_settlement_fail_atomic(text,uuid,text),
 public.vf_founder_settlement_dashboard(text) to service_role;

commit;
 or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false) then raise exception 'Founder session expired' using errcode='42501'; end if;
 if p_status is null or p_status not in ('verified','rejected','reversed') then raise exception 'Invalid donation transition' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(782601,1);
 select * into strict d from public.donations where id=p_id for update;
 if d.status=p_status then return to_jsonb(d); end if;
 if not coalesce(((d.status='pending' and p_status in ('verified','rejected')) or (d.status='verified' and p_status='reversed')),false) then raise exception 'Invalid donation transition' using errcode='22023'; end if;
 if p_status='reversed' then
   if (select coalesce(sum(amount),0) from public.expenses where status in ('approved','processing','paid','failed'))
      > (select coalesce(sum(amount),0) from public.donations where status='verified')-d.amount
   then raise exception 'Donation reversal would exceed available funds' using errcode='23514'; end if;
 end if;
 previous_marker:=coalesce(current_setting('vf.financial_rpc',true),'');
 perform pg_catalog.set_config('vf.financial_rpc','donation_atomic',true);
 if p_status='verified' then
   target_case:=d.case_id; target_grant:=d.fund_grant_application_id;
   if target_case is null and target_grant is null and nullif(d.target_label,'') is not null then
     select id into target_case from public.rescue_cases where case_code=d.target_label and publication='published';
     if target_case is null then select id into target_grant from public.fund_grant_applications where reference_code=d.target_label and status in ('approved','assistance_provided'); end if;
   end if;
   if target_case is not null and target_grant is not null then raise exception 'Ambiguous allocation'; end if;
   update public.donations set status=p_status,case_id=target_case,fund_grant_application_id=target_grant,verified_at=now() where id=p_id returning * into d;
 else
   update public.donations set status=p_status where id=p_id returning * into d;
 end if;
 perform pg_catalog.set_config('vf.financial_rpc',previous_marker,true);
 insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail)
 values(null,'founder','Donations','Donation '||p_status,p_id::text,p_id::text,'Atomic Founder review');
 return to_jsonb(d);
end;
$donation$;

create table if not exists public.payout_settlement_attempts (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id),
  attempt_no integer not null check(attempt_no>0),
  status text not null check(status in ('processing','paid','failed')),
  idempotency_key uuid not null unique,
  payout_reference text,
  normalized_reference text,
  evidence_path text,
  evidence_sha256 text,
  evidence_mime text,
  evidence_size bigint,
  uploaded_at timestamptz,
  verified_by_role text,
  verifier_session_hash text,
  verified_at timestamptz,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(expense_id,attempt_no),
  check(payout_reference is null or (length(btrim(payout_reference)) between 3 and 160)),
  check(normalized_reference is null or normalized_reference ~ '^[a-z0-9._:/-]{3,160}$'),
  check(evidence_sha256 is null or evidence_sha256 ~ '^[0-9a-f]{64}$'),
  check(evidence_mime is null or evidence_mime in ('application/pdf','image/jpeg','image/png')),
  check(evidence_size is null or evidence_size between 1 and 5242880),
  check(status<>'paid' or (
    payout_reference is not null and normalized_reference is not null
    and evidence_path is not null and evidence_sha256 is not null
    and evidence_mime is not null and evidence_size is not null
    and uploaded_at is not null and verified_by_role='founder'
    and verifier_session_hash ~ '^[0-9a-f]{64}$' and verified_at is not null
  ))
);
create unique index if not exists vf_payout_settlement_reference_unique
  on public.payout_settlement_attempts(normalized_reference)
  where normalized_reference is not null;
create unique index if not exists vf_payout_one_processing_attempt_per_expense
  on public.payout_settlement_attempts(expense_id) where status='processing';
create index if not exists vf_payout_attempts_expense_history
  on public.payout_settlement_attempts(expense_id,attempt_no desc);

create table if not exists public.payout_settlement_events (
  id bigint generated always as identity primary key,
  settlement_id uuid not null references public.payout_settlement_attempts(id),
  expense_id uuid not null references public.expenses(id),
  event_type text not null check(event_type in ('processing_started','evidence_attached','settled','failed','retry_started')),
  actor_role text not null check(actor_role='founder'),
  actor_session_hash text not null check(actor_session_hash ~ '^[0-9a-f]{64}$'),
  event_detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists vf_payout_events_expense_history
  on public.payout_settlement_events(expense_id,created_at desc,id desc);

create or replace function private.vf_reject_settlement_event_mutation()
returns trigger language plpgsql security invoker set search_path='' as $event$
begin
  raise exception 'Settlement history is immutable' using errcode='42501';
end
$event$;
revoke all on function private.vf_reject_settlement_event_mutation() from public,anon,authenticated,service_role;
drop trigger if exists vf_payout_events_immutable on public.payout_settlement_events;
create trigger vf_payout_events_immutable before update or delete on public.payout_settlement_events
for each row execute function private.vf_reject_settlement_event_mutation();

alter table public.payout_settlement_attempts enable row level security;
alter table public.payout_settlement_events enable row level security;
revoke all on public.payout_settlement_attempts,public.payout_settlement_events from public,anon,authenticated;
grant select,insert,update on public.payout_settlement_attempts to service_role;
grant select,insert on public.payout_settlement_events to service_role;
revoke update,delete on public.payout_settlement_events from service_role;

-- Private evidence bucket. Only the service-role Edge Function can read/write it;
-- no anonymous or authenticated client policy is created.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('expense-settlement-evidence','expense-settlement-evidence',false,5242880,
       array['application/pdf','image/jpeg','image/png']::text[])
on conflict(id) do update set public=false,file_size_limit=5242880,
  allowed_mime_types=array['application/pdf','image/jpeg','image/png']::text[];

drop policy if exists vf_settlement_evidence_client_deny on storage.objects;
create policy vf_settlement_evidence_client_deny on storage.objects
for all to anon,authenticated
using (bucket_id='expense-settlement-evidence' and false)
with check (bucket_id='expense-settlement-evidence' and false);

create or replace function public.vf_expense_settlement_start_atomic(
  p_token_hash text,p_expense_id uuid,p_idempotency_key uuid
) returns jsonb language plpgsql security definer set search_path='' as $start$
declare e public.expenses; a public.payout_settlement_attempts; n integer; marker text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_idempotency_key is null then raise exception 'Idempotency key required' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(782601,1);
  select * into strict e from public.expenses where id=p_expense_id for update;
  select * into a from public.payout_settlement_attempts where idempotency_key=p_idempotency_key;
  if found then
    if a.expense_id<>p_expense_id then raise exception 'Idempotency key belongs to another expense' using errcode='23505'; end if;
    return to_jsonb(a);
  end if;
  if e.status not in ('approved','failed') then raise exception 'Only approved or failed expenses can enter processing' using errcode='22023'; end if;
  select coalesce(max(attempt_no),0)+1 into n from public.payout_settlement_attempts where expense_id=p_expense_id;
  insert into public.payout_settlement_attempts(expense_id,attempt_no,status,idempotency_key)
    values(p_expense_id,n,'processing',p_idempotency_key) returning * into a;
  marker:=coalesce(current_setting('vf.financial_rpc',true),'');
  perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
  update public.expenses set status='processing' where id=p_expense_id returning * into e;
  perform pg_catalog.set_config('vf.financial_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,p_expense_id,case when n=1 then 'processing_started' else 'retry_started' end,'founder',p_token_hash,jsonb_build_object('attempt_no',n));
  return to_jsonb(a);
end
$start$;

create or replace function public.vf_expense_settlement_evidence_atomic(
  p_token_hash text,p_settlement_id uuid,p_object_path text,p_sha256 text,p_mime text,p_size bigint
) returns jsonb language plpgsql security definer set search_path='' as $evidence$
declare a public.payout_settlement_attempts;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_object_path is null or p_object_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f]{64}$'
     or p_sha256 !~ '^[0-9a-f]{64}$'
     or p_mime not in ('application/pdf','image/jpeg','image/png')
     or p_size not between 1 and 5242880
  then raise exception 'Invalid settlement evidence metadata' using errcode='22023'; end if;
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  if a.status<>'processing' or a.evidence_path is not null then
    raise exception 'Evidence cannot be replaced or attached to a non-processing attempt' using errcode='22023';
  end if;
  update public.payout_settlement_attempts set evidence_path=p_object_path,evidence_sha256=p_sha256,
    evidence_mime=p_mime,evidence_size=p_size,uploaded_at=now(),updated_at=now()
    where id=p_settlement_id returning * into a;
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,a.expense_id,'evidence_attached','founder',p_token_hash,
      jsonb_build_object('sha256',p_sha256,'mime',p_mime,'size',p_size));
  return to_jsonb(a);
end
$evidence$;

create or replace function public.vf_expense_settlement_verify_atomic(
  p_token_hash text,p_settlement_id uuid,p_payout_reference text,p_expected_sha256 text
) returns jsonb language plpgsql security definer set search_path='' as $verify$
declare a public.payout_settlement_attempts; e public.expenses; normalized text; marker text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  if p_payout_reference is null or length(btrim(p_payout_reference)) not between 3 and 160
     or p_payout_reference !~ '^[A-Za-z0-9][A-Za-z0-9 ._:/-]{1,159}$'
  then raise exception 'Invalid payout reference' using errcode='22023'; end if;
  normalized:=lower(regexp_replace(btrim(p_payout_reference),'\s+','','g'));
  if normalized !~ '^[a-z0-9._:/-]{3,160}$' then raise exception 'Invalid normalized payout reference' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(782601,1);
  select * into strict a from public.payout_settlement_attempts where id=p_settlement_id for update;
  select * into strict e from public.expenses where id=a.expense_id for update;
  if a.status<>'processing' or e.status<>'processing' or a.evidence_path is null
     or a.evidence_sha256 is null or a.evidence_sha256<>p_expected_sha256
  then raise exception 'Verified evidence is required before settlement' using errcode='23514'; end if;
  update public.payout_settlement_attempts set status='paid',payout_reference=btrim(p_payout_reference),
    normalized_reference=normalized,verified_by_role='founder',verifier_session_hash=p_token_hash,
    verified_at=now(),updated_at=now() where id=p_settlement_id returning * into a;
  marker:=coalesce(current_setting('vf.financial_rpc',true),'');
  perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
  update public.expenses set status='paid',payout_reference=btrim(p_payout_reference) where id=e.id returning * into e;
  perform pg_catalog.set_config('vf.financial_rpc',marker,true);
  insert into public.payout_settlement_events(settlement_id,expense_id,event_type,actor_role,actor_session_hash,event_detail)
    values(a.id,e.id,'settled','founder',p_token_hash,jsonb_build_object('reference_normalized',normalized,'evidence_sha256',a.evidence_sha256));
  insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail)
    values(null,'founder','Expenses','Expense paid / settled',e.id::text,e.id::text,
      'Settlement verified with independent evidence; reference fingerprint='||left(encode(extensions.digest(normalized,'sha256'),'hex'),16));
  return to_jsonb(a);
end
$verify$;

create or replace function public.vf_expense_settlement_fail_atomic(
  p_token_hash text,p_settlement_id uuid,p_reason text
) returns jsonb language plpgsql security definer set search_path='' as $fail$
declare a public.payout_settlement_attempts; e public.expenses; marker text;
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
  update public.payout_settlement_attempts set status='failed',failure_reason=btrim(p_reason),updated_at=now()
    where id=p_settlement_id returning * into a;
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
returns jsonb language plpgsql security definer set search_path='' as $dashboard$
declare result jsonb;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
  then raise exception 'Founder session expired' using errcode='42501'; end if;
  select jsonb_build_object(
    'donations_received',coalesce((select sum(coalesce(gross_amount,amount)) from public.donations),0),
    'donations_verified',coalesce((select sum(coalesce(gross_amount,amount)) from public.donations where status='verified'),0),
    'funds_allocated',coalesce((select sum(amount) from public.donations where status='verified'),0),
    'expenses_approved',coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid','failed')),0),
    'expenses_paid',coalesce((select sum(amount) from public.expenses where status='paid'),0),
    'remaining_available_balance',
      coalesce((select sum(amount) from public.donations where status='verified'),0)
      -coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid','failed')),0),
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

revoke all on function public.vf_expense_settlement_start_atomic(text,uuid,uuid),
 public.vf_expense_settlement_evidence_atomic(text,uuid,text,text,text,bigint),
 public.vf_expense_settlement_verify_atomic(text,uuid,text,text),
 public.vf_expense_settlement_fail_atomic(text,uuid,text),
 public.vf_founder_settlement_dashboard(text) from public,anon,authenticated;
grant execute on function public.vf_expense_settlement_start_atomic(text,uuid,uuid),
 public.vf_expense_settlement_evidence_atomic(text,uuid,text,text,text,bigint),
 public.vf_expense_settlement_verify_atomic(text,uuid,text,text),
 public.vf_expense_settlement_fail_atomic(text,uuid,text),
 public.vf_founder_settlement_dashboard(text) to service_role;

commit;
