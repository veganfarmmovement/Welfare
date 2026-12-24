\set ON_ERROR_STOP on
-- Synthetic rows only. This test proves direct PostgREST/service-role status updates
-- are blocked while the approved atomic RPCs still work.
insert into public.donations(id,amount,status,upi_reference,donor_name,category,show_name)
values ('10000000-0000-0000-0000-000000000034',300,'pending','DIRECT-GUARD-034','Private Donor','Animal Welfare',false);
insert into public.expenses(id,amount,status,payout_reference)
values ('20000000-0000-0000-0000-000000000034',50,'pending','DIRECT-GUARD-EXP-034');

set role service_role;
do $guard$
begin
  begin
    update public.donations set status='verified' where id='10000000-0000-0000-0000-000000000034';
    raise exception 'Direct donation status update unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.expenses set status='approved' where id='20000000-0000-0000-0000-000000000034';
    raise exception 'Direct expense status update unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
end
$guard$;
select public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000034','verified');
select public.vf_review_expense_atomic(repeat('a',64),'20000000-0000-0000-0000-000000000034','approved');
reset role;

-- Non-financial donor visibility changes remain possible and keep the public projection synchronized.
-- The database owner changes only the donor visibility column here; the status guard does not fire.
update public.donations set show_name=true where id='10000000-0000-0000-0000-000000000034';

do $check$
begin
 if (select status from public.donations where id='10000000-0000-0000-0000-000000000034')<>'verified'
   then raise exception 'Atomic donation verification failed'; end if;
 if (select status from public.expenses where id='20000000-0000-0000-0000-000000000034')<>'approved'
   then raise exception 'Atomic expense approval failed'; end if;
 if not exists(select 1 from public.public_donation_feed where donation_id='10000000-0000-0000-0000-000000000034' and donor='Private Donor')
   then raise exception 'Donor visibility did not sync public feed'; end if;
end
$check$;

set role service_role;
select public.vf_review_expense_atomic(repeat('a',64),'20000000-0000-0000-0000-000000000034','reversed');
select public.vf_review_donation_atomic(repeat('a',64),'10000000-0000-0000-0000-000000000034','reversed');
reset role;
\echo Financial direct-write guard assertions passed
