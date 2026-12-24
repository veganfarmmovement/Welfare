\set ON_ERROR_STOP on
-- Disposable PostgreSQL 16 only. All rows, evidence objects and references are synthetic.
alter table public.donations add column if not exists gross_amount numeric;
alter table public.donations add column if not exists operating_allocation numeric;
alter table public.expenses add column if not exists payout_reference text;
alter table public.expenses add column if not exists created_at timestamptz not null default now();
grant select,insert on storage.objects to anon,authenticated;
grant usage on schema storage to anon,authenticated;

insert into public.donations(id,amount,gross_amount,operating_allocation,status,upi_reference)
values('30000000-0000-0000-0000-000000000036',100000,125000,25000,'verified','SYNTHETIC-036-DONATION')
on conflict(id) do nothing;
insert into public.expenses(id,amount,status)
values
 ('40000000-0000-0000-0000-000000000036',100,'approved'),
 ('40000000-0000-0000-0000-000000000037',100,'approved'),
 ('40000000-0000-0000-0000-000000000038',100,'approved')
on conflict(id) do nothing;

do $tests$
declare a1 jsonb; a2 jsonb; a3 jsonb; a4 jsonb; event_id bigint; p text; p_wrong text; available numeric; dash_before jsonb; dash_after jsonb; received_before numeric; verified_count bigint;
begin
  -- Start is idempotent; duplicate start key does not create another payout attempt.
  a1:=public.vf_expense_settlement_start_atomic(repeat('a',64),'40000000-0000-0000-0000-000000000036','50000000-0000-0000-0000-000000000036');
  a2:=public.vf_expense_settlement_start_atomic(repeat('a',64),'40000000-0000-0000-0000-000000000036','50000000-0000-0000-0000-000000000036');
  if a1->>'id'<>a2->>'id' then raise exception 'Idempotent start created a second attempt'; end if;
  if (select status from public.expenses where id='40000000-0000-0000-0000-000000000036')<>'processing' then raise exception 'Expense did not enter processing'; end if;

  -- Paid is impossible without evidence.
  begin
    perform public.vf_expense_settlement_verify_atomic(repeat('a',64),(a1->>'id')::uuid,'SYNTHETIC-NO-EVIDENCE','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    raise exception 'Settlement without evidence unexpectedly succeeded';
  exception when check_violation then null;
  end;

  p:='40000000-0000-0000-0000-000000000036/'||(a1->>'id')||'/'||repeat('b',64);
  p_wrong:='40000000-0000-0000-0000-000000000037/'||(a1->>'id')||'/'||repeat('b',64);
  insert into storage.objects(bucket_id,name,metadata)
    values('expense-settlement-evidence',p_wrong,jsonb_build_object('mimetype','application/pdf'));
  begin
    perform public.vf_expense_settlement_evidence_atomic(repeat('a',64),(a1->>'id')::uuid,p_wrong,repeat('b',64),'application/pdf',1024);
    raise exception 'Evidence path from another expense was accepted';
  exception when invalid_parameter_value then null;
  end;
  insert into storage.objects(bucket_id,name,metadata)
    values('expense-settlement-evidence',p,jsonb_build_object('mimetype','application/pdf'));
  perform public.vf_expense_settlement_evidence_atomic(repeat('a',64),(a1->>'id')::uuid,p,repeat('b',64),'application/pdf',1024);
  if (select uploaded_by_role from public.payout_settlement_attempts where id=(a1->>'id')::uuid)<>'founder'
     or (select uploader_session_hash from public.payout_settlement_attempts where id=(a1->>'id')::uuid)<>repeat('a',64)
  then raise exception 'Evidence uploader ownership identity missing'; end if;
  perform public.vf_expense_settlement_verify_atomic(repeat('a',64),(a1->>'id')::uuid,'BANK REF 036 A',repeat('b',64));
  if (select status from public.expenses where id='40000000-0000-0000-0000-000000000036')<>'paid' then raise exception 'Evidence-backed settlement did not mark paid'; end if;
  if (select verified_by_role from public.payout_settlement_attempts where id=(a1->>'id')::uuid)<>'founder'
     or (select verified_at from public.payout_settlement_attempts where id=(a1->>'id')::uuid) is null
  then raise exception 'Settlement verifier identity/time missing'; end if;

  -- Reference normalization prevents duplicate settlement across separate expenses.
  a2:=public.vf_expense_settlement_start_atomic(repeat('a',64),'40000000-0000-0000-0000-000000000037','50000000-0000-0000-0000-000000000037');
  p:='40000000-0000-0000-0000-000000000037/'||(a2->>'id')||'/'||repeat('c',64);
  insert into storage.objects(bucket_id,name,metadata) values('expense-settlement-evidence',p,'{}');
  perform public.vf_expense_settlement_evidence_atomic(repeat('a',64),(a2->>'id')::uuid,p,repeat('c',64),'application/pdf',2048);
  begin
    perform public.vf_expense_settlement_verify_atomic(repeat('a',64),(a2->>'id')::uuid,' bank ref 036 a ',repeat('c',64));
    raise exception 'Duplicate normalized payout reference unexpectedly succeeded';
  exception when unique_violation then null;
  end;
  if (select status from public.expenses where id='40000000-0000-0000-0000-000000000037')<>'processing' then raise exception 'Duplicate reference did not roll back expense status'; end if;

  -- Failure preserves history; retry uses a new idempotency key and attempt number.
  a3:=public.vf_expense_settlement_start_atomic(repeat('a',64),'40000000-0000-0000-0000-000000000038','50000000-0000-0000-0000-000000000038');
  perform public.vf_expense_settlement_fail_atomic(repeat('a',64),(a3->>'id')::uuid,'Synthetic bank decline');
  if (select status from public.expenses where id='40000000-0000-0000-0000-000000000038')<>'failed' then raise exception 'Failure state not recorded'; end if;
  a4:=public.vf_expense_settlement_start_atomic(repeat('a',64),'40000000-0000-0000-0000-000000000038','50000000-0000-0000-0000-000000000039');
  if (a4->>'attempt_no')::int<>2 then raise exception 'Retry did not create attempt 2'; end if;
  p:='40000000-0000-0000-0000-000000000038/'||(a4->>'id')||'/'||repeat('d',64);
  insert into storage.objects(bucket_id,name,metadata) values('expense-settlement-evidence',p,'{}');
  perform public.vf_expense_settlement_evidence_atomic(repeat('a',64),(a4->>'id')::uuid,p,repeat('d',64),'image/png',2048);
  perform public.vf_expense_settlement_verify_atomic(repeat('a',64),(a4->>'id')::uuid,'BANK REF 036 C',repeat('d',64));
  if (select status from public.expenses where id='40000000-0000-0000-0000-000000000038')<>'paid' then raise exception 'Retry settlement failed'; end if;
  if (select count(*) from public.payout_settlement_attempts where expense_id='40000000-0000-0000-0000-000000000038')<>2 then raise exception 'Failed attempt history was not preserved'; end if;

  -- A failed payment retry must re-check the available balance; committed approved,
  -- processing and paid expenses cannot be funded twice.
  insert into public.expenses(id,amount,status)
    values('40000000-0000-0000-0000-000000000039',600,'pending'),
          ('40000000-0000-0000-0000-000000000040',100,'pending'),
          ('40000000-0000-0000-0000-000000000041',100,'failed');
  perform public.vf_review_expense_atomic(repeat('a',64),'40000000-0000-0000-0000-000000000039','approved');
  perform public.vf_review_expense_atomic(repeat('a',64),'40000000-0000-0000-0000-000000000040','approved');
  select coalesce((select sum(amount) from public.donations where status='verified'),0)
    -coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid')),0)
    into available;
  if available>0 then
    insert into public.expenses(id,amount,status) values('40000000-0000-0000-0000-000000000042',available,'pending');
    perform public.vf_review_expense_atomic(repeat('a',64),'40000000-0000-0000-0000-000000000042','approved');
  end if;
  begin
    perform public.vf_expense_settlement_start_atomic(repeat('a',64),'40000000-0000-0000-0000-000000000041','50000000-0000-0000-0000-000000000041');
    raise exception 'Failed payment retry exceeded available balance';
  exception when check_violation then null;
  end;
  if exists(select 1 from public.payout_settlement_attempts where expense_id='40000000-0000-0000-0000-000000000041') then
    raise exception 'Insufficient-balance retry created a payout attempt';
  end if;

  -- Donation reversal must include already-paid and in-flight settlement commitments.
  begin
    perform public.vf_review_donation_atomic(repeat('a',64),'30000000-0000-0000-0000-000000000036','reversed');
    raise exception 'Donation reversal uncovered committed expenses';
  exception when check_violation then null;
  end;

  -- Immutable event history.
  select id into event_id from public.payout_settlement_events where settlement_id=(a1->>'id')::uuid limit 1;
  begin update public.payout_settlement_events set event_detail='{}' where id=event_id; raise exception 'Event update unexpectedly succeeded';
  exception when insufficient_privilege then null; end;
  if (select count(*) from public.payout_settlement_events where settlement_id=(a1->>'id')::uuid)<3 then raise exception 'Settlement event history incomplete'; end if;

  -- Settled expense amounts, rows and terminal attempts cannot be rewritten or deleted.
  begin update public.expenses set amount=amount+1 where id='40000000-0000-0000-0000-000000000036'; raise exception 'Paid expense amount was editable';
  exception when insufficient_privilege then null; end;
  begin delete from public.expenses where id='40000000-0000-0000-0000-000000000036'; raise exception 'Paid expense was deletable';
  exception when insufficient_privilege then null; end;
  begin update public.payout_settlement_attempts set evidence_sha256=repeat('f',64) where id=(a1->>'id')::uuid; raise exception 'Paid settlement attempt was editable';
  exception when insufficient_privilege then null; end;
  begin delete from public.payout_settlement_attempts where id=(a1->>'id')::uuid; raise exception 'Settlement attempt was deletable';
  exception when insufficient_privilege then null; end;

  -- Dashboard metrics are authoritative: pending submissions are not counted as receipts.
  dash_before:=public.vf_founder_settlement_dashboard(repeat('a',64));
  received_before:=(dash_before->>'donations_received')::numeric;
  verified_count:=(select count(*) from public.donations where status='verified');
  if (dash_before->>'donations_verified')::bigint<>verified_count then raise exception 'Verified donation count mismatch'; end if;
  if (dash_before->>'funds_allocated')::numeric<>(select coalesce(sum(amount),0) from public.donations where status='verified') then raise exception '80/20 project allocation dashboard mismatch'; end if;
  insert into public.donations(id,amount,gross_amount,operating_allocation,status,upi_reference)
    values('30000000-0000-0000-0000-000000000037',800000,1000000,200000,'pending','SYNTHETIC-PENDING-036');
  dash_after:=public.vf_founder_settlement_dashboard(repeat('a',64));
  if (dash_after->>'donations_received')::numeric<>received_before then raise exception 'Pending submission was incorrectly counted as received'; end if;
  if (dash_after->>'expenses_paid')::numeric<200 then raise exception 'Dashboard paid expense total missing'; end if;
end
$tests$;

-- Simulate an overly broad existing permissive client policy. The restrictive bucket policy
-- must still deny access to settlement evidence without affecting other storage buckets.
drop policy if exists vf_test_broad_storage_allow on storage.objects;
create policy vf_test_broad_storage_allow on storage.objects
for all to anon,authenticated using (true) with check (true);

-- Client roles cannot read or upload settlement evidence through Storage.
set role anon;
do $anon$
begin
 if (select count(*) from storage.objects where bucket_id='expense-settlement-evidence')<>0 then raise exception 'Anonymous user can read settlement evidence'; end if;
 begin
   insert into storage.objects(bucket_id,name) values('expense-settlement-evidence','unauthorized/object');
   raise exception 'Anonymous user uploaded settlement evidence';
 exception when insufficient_privilege then null; end;
end
$anon$;
reset role;

-- Team role also receives no private evidence read access.
set role authenticated;
do $team$
begin
 if (select count(*) from storage.objects where bucket_id='expense-settlement-evidence')<>0 then raise exception 'Authenticated Team can read settlement evidence'; end if;
end
$team$;
reset role;

do $privileges$
begin
 if has_table_privilege('service_role','public.payout_settlement_attempts','UPDATE')
    or has_table_privilege('service_role','public.payout_settlement_attempts','DELETE')
    or has_table_privilege('service_role','public.payout_settlement_attempts','INSERT')
 then raise exception 'Service role has direct settlement attempt write privileges'; end if;
end
$privileges$;
drop policy if exists vf_test_broad_storage_allow on storage.objects;

\echo Directive 036 payout settlement and private-storage assertions passed
