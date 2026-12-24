-- Candidate RPC: apply only after isolated integration and separate hosted approval.
begin;
create or replace function public.vf_review_donation_atomic(p_token_hash text,p_id uuid,p_status text)
returns jsonb language plpgsql security definer set search_path='' as $body$
declare d public.donations; target_case uuid; target_grant uuid;
begin
 if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64} then raise exception 'Founder session expired' using errcode='42501'; end if;
 if p_status is null or p_status not in ('verified','rejected','reversed') then raise exception 'Invalid donation transition' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(782601,1);
 select * into strict d from public.donations where id=p_id for update;
 if d.status=p_status then return to_jsonb(d); end if;
 if not coalesce(((d.status='pending' and p_status in ('verified','rejected')) or (d.status='verified' and p_status='reversed')),false) then raise exception 'Invalid donation transition'; end if;
 if p_status='verified' then
   target_case:=d.case_id; target_grant:=d.fund_grant_application_id;
   if target_case is null and target_grant is null and nullif(d.target_label,'') is not null then
     select id into target_case from public.rescue_cases where case_code=d.target_label and publication='published';
     if target_case is null then
       select id into target_grant from public.fund_grant_applications where reference_code=d.target_label and status in ('approved','assistance_provided');
     end if;
   end if;
   if target_case is not null and target_grant is not null then raise exception 'Ambiguous allocation'; end if;
   update public.donations set status=p_status,case_id=target_case,fund_grant_application_id=target_grant,verified_at=now() where id=p_id returning * into d;
 else
   update public.donations set status=p_status where id=p_id returning * into d;
 end if;
 -- Existing donation feed and financial aggregate triggers execute in this transaction.
 insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail)
 values(null,'founder','Donations','Donation '||p_status,p_id::text,p_id::text,'Atomic Founder review');
 return to_jsonb(d);
end;
$body$;
revoke all on function public.vf_review_donation_atomic(text,uuid,text) from public,anon,authenticated;
grant execute on function public.vf_review_donation_atomic(text,uuid,text) to service_role;
commit;
 or not coalesce(public.vf_founder_gate_session_valid(p_token_hash),false) then raise exception 'Founder session expired' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(782601,1);
 select * into strict d from public.donations where id=p_id for update;
 if d.status=p_status then return to_jsonb(d); end if;
 if not ((d.status='pending' and p_status in ('verified','rejected')) or (d.status='verified' and p_status='reversed')) then raise exception 'Invalid donation transition'; end if;
 if p_status='verified' then
   target_case:=d.case_id; target_grant:=d.fund_grant_application_id;
   if target_case is null and target_grant is null and nullif(d.target_label,'') is not null then
     select id into target_case from public.rescue_cases where case_code=d.target_label and publication='published';
     if target_case is null then
       select id into target_grant from public.fund_grant_applications where reference_code=d.target_label and status in ('approved','assistance_provided');
     end if;
   end if;
   if target_case is not null and target_grant is not null then raise exception 'Ambiguous allocation'; end if;
   update public.donations set status=p_status,case_id=target_case,fund_grant_application_id=target_grant,verified_at=now() where id=p_id returning * into d;
 else
   update public.donations set status=p_status where id=p_id returning * into d;
 end if;
 -- Existing donation feed and financial aggregate triggers execute in this transaction.
 insert into public.audit_log(actor,actor_role,module,action,record_id,record_ref,detail)
 values(null,'founder','Donations','Donation '||p_status,p_id::text,p_id::text,'Atomic Founder review');
 return to_jsonb(d);
end;
$body$;
revoke all on function public.vf_review_donation_atomic(text,uuid,text) from public,anon,authenticated;
grant execute on function public.vf_review_donation_atomic(text,uuid,text) to service_role;
commit;
