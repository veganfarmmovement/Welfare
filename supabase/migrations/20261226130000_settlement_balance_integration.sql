-- Keep settlement commitments in the shared financial balance.
-- A failed external payment releases its reservation; approved, processing and paid remain committed.
begin;

create or replace function public.vf_review_expense_atomic(p_token_hash text,p_id uuid,p_status text)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare e public.expenses; balance numeric; previous_marker text;
begin
 if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
    or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
 then raise exception 'Founder session expired' using errcode='42501'; end if;
 if p_status is null or p_status not in ('approved','rejected','reversed') then
   raise exception 'Invalid expense transition' using errcode='22023';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(782601,1);
 select * into strict e from public.expenses where id=p_id for update;
 if e.status=p_status then return to_jsonb(e); end if;
 if not coalesce((e.status='pending' and p_status in ('approved','rejected')) or (e.status='approved' and p_status='reversed'),false) then
   raise exception 'Invalid expense transition' using errcode='22023';
 end if;
 if p_status='approved' then
   select coalesce((select sum(amount) from public.donations where status='verified'),0)
     -coalesce((select sum(amount) from public.expenses where status in ('approved','processing','paid')),0)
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
$fn$;

create or replace function public.vf_review_donation_atomic(p_token_hash text,p_id uuid,p_status text)
returns jsonb language plpgsql security definer set search_path='' as $body$
declare d public.donations; target_case uuid; target_grant uuid; previous_marker text;
begin
 if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
    or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false)
 then raise exception 'Founder session expired' using errcode='42501'; end if;
 if p_status is null or p_status not in ('verified','rejected','reversed') then
   raise exception 'Invalid donation transition' using errcode='22023';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(782601,1);
 select * into strict d from public.donations where id=p_id for update;
 if d.status=p_status then return to_jsonb(d); end if;
 if not coalesce(((d.status='pending' and p_status in ('verified','rejected')) or (d.status='verified' and p_status='reversed')),false) then
   raise exception 'Invalid donation transition' using errcode='22023';
 end if;
 if p_status='reversed' then
   if (select coalesce(sum(amount),0) from public.expenses where status in ('approved','processing','paid'))
      > (select coalesce(sum(amount),0) from public.donations where status='verified') - d.amount
   then
      raise exception 'Donation reversal would exceed available funds' using errcode='23514';
   end if;
 end if;
 previous_marker:=coalesce(current_setting('vf.financial_rpc',true),'');
 perform pg_catalog.set_config('vf.financial_rpc','donation_atomic',true);
 if p_status='verified' then
   target_case:=d.case_id; target_grant:=d.fund_grant_application_id;
   if target_case is null and target_grant is null and nullif(d.target_label,'') is not null then
     select id into target_case from public.rescue_cases where case_code=d.target_label and publication='published';
     if target_case is null then
       select id into target_grant from public.fund_grant_applications where reference_code=d.target_label and status in ('approved','assistance_provided');
     end if;
   end if;
   if target_case is not null and target_grant is not null then raise exception 'Ambiguous allocation'; end if;
   update public.donations set status=p_status,case_id=target_case,fund_grant_application_id=target_grant,verified_at=now()
     where id=p_id returning * into d;
 else
   update public.donations set status=p_status where id=p_id returning * into d;
 end if;
 perform pg_catalog.set_config('vf.financial_rpc',previous_marker,true);
 insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail)
 values(null,'founder','Donations','Donation '||p_status,p_id::text,p_id::text,'Atomic Founder review');
 return to_jsonb(d);
end;
$body$;

revoke all on function public.vf_review_expense_atomic(text,uuid,text) from public,anon,authenticated;
revoke all on function public.vf_review_donation_atomic(text,uuid,text) from public,anon,authenticated;
grant execute on function public.vf_review_expense_atomic(text,uuid,text) to service_role;
grant execute on function public.vf_review_donation_atomic(text,uuid,text) to service_role;

commit;
