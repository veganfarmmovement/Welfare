begin;
create or replace function public.vf_review_expense_atomic(p_token_hash text,p_id uuid,p_status text)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare e public.expenses; balance numeric; previous_marker text;
begin
 if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false) then raise exception 'Founder session expired' using errcode='42501'; end if;
 if p_status is null or p_status not in ('approved','rejected','reversed') then raise exception 'Invalid expense transition' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(782601,1);
 select * into strict e from public.expenses where id=p_id for update;
 if e.status=p_status then return to_jsonb(e); end if;
 if not coalesce((e.status='pending' and p_status in ('approved','rejected')) or (e.status='approved' and p_status='reversed'),false) then raise exception 'Invalid expense transition' using errcode='22023'; end if;
 if p_status='approved' then
 select coalesce((select sum(amount) from public.donations where status='verified'),0)-coalesce((select sum(amount) from public.expenses where status='approved'),0) into balance;
 if e.amount>balance then raise exception 'Insufficient available balance' using errcode='23514'; end if;
 end if;
 previous_marker := coalesce(current_setting('vf.financial_rpc',true),'');
 perform pg_catalog.set_config('vf.financial_rpc','expense_atomic',true);
 update public.expenses set status=p_status where id=p_id returning * into e;
 perform pg_catalog.set_config('vf.financial_rpc',previous_marker,true);
 insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail) values(null,'founder','Expenses','Expense '||p_status,p_id::text,p_id::text,'Atomic Founder review');
 return to_jsonb(e);
end;
$fn$;
revoke all on function public.vf_review_expense_atomic(text,uuid,text) from public,anon,authenticated;
grant execute on function public.vf_review_expense_atomic(text,uuid,text) to service_role;
commit;
