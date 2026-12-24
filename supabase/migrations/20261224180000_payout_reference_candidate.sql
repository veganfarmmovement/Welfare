-- Isolated candidate; never backfills or edits historical payment records.
-- Approval is not proof of bank settlement. This index enforces uniqueness only
-- when a verifiable payout reference is explicitly recorded on a settled expense.
begin;
alter table public.expenses add column if not exists payout_reference text;
create unique index if not exists vf_expenses_settled_payout_reference_unique
on public.expenses (lower(btrim(payout_reference)))
where payout_reference is not null
  and btrim(payout_reference) <> ''
  and status in ('approved','paid');
commit;
