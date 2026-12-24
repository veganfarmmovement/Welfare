-- Candidate only. Applied exclusively to disposable PostgreSQL in CI.
-- Blocks client/service-role direct status writes; only the atomic SECURITY DEFINER
-- RPCs may set the transaction-local authorization marker.
begin;

create or replace function private.vf_guard_financial_status_transition()
returns trigger
language plpgsql
security invoker
set search_path=''
as $guard$
declare marker text;
begin
  if old.status is distinct from new.status then
    marker := coalesce(current_setting('vf.financial_rpc',true),'');
    if current_user <> 'postgres'
       or marker <> (case when tg_table_name='donations' then 'donation_atomic' else 'expense_atomic' end) then
      raise exception 'Financial status changes require the authorized atomic Founder RPC'
        using errcode='42501';
    end if;
  end if;
  return new;
end;
$guard$;
revoke all on function private.vf_guard_financial_status_transition() from public,anon,authenticated,service_role;

drop trigger if exists vf_donation_status_atomic_guard on public.donations;
create trigger vf_donation_status_atomic_guard
before update of status on public.donations
for each row execute function private.vf_guard_financial_status_transition();

drop trigger if exists vf_expense_status_atomic_guard on public.expenses;
create trigger vf_expense_status_atomic_guard
before update of status on public.expenses
for each row execute function private.vf_guard_financial_status_transition();

commit;
