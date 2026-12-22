-- Public financial transparency: distinguish gross received donations from net project allocations,
-- and expose only aggregate expense-record counts so an empty expense table is not presented as
-- proof that no spending occurred.
ALTER TABLE public.public_financial_totals
  ADD COLUMN IF NOT EXISTS verified_gross_received numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS expense_record_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS approved_expense_record_count integer NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION private.refresh_public_financial_totals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
begin
  insert into public.public_financial_totals(
    id, verified_donations, approved_expenses, operating_allocations,
    verified_gross_received, expense_record_count, approved_expense_record_count, updated_at
  )
  values (
    true,
    (select coalesce(sum(amount),0) from public.donations where status='verified'),
    (select coalesce(sum(amount),0) from public.expenses where status='approved'),
    (select coalesce(sum(operating_allocation),0) from public.donations where status='verified'),
    (select coalesce(sum(coalesce(gross_amount,amount)),0) from public.donations where status='verified'),
    (select count(*)::integer from public.expenses),
    (select count(*)::integer from public.expenses where status='approved'),
    now()
  )
  on conflict (id) do update
  set verified_donations=excluded.verified_donations,
      approved_expenses=excluded.approved_expenses,
      operating_allocations=excluded.operating_allocations,
      verified_gross_received=excluded.verified_gross_received,
      expense_record_count=excluded.expense_record_count,
      approved_expense_record_count=excluded.approved_expense_record_count,
      updated_at=excluded.updated_at;
  if TG_OP='DELETE' then return OLD; else return NEW; end if;
end
$function$;

UPDATE public.public_financial_totals
SET verified_gross_received=(SELECT coalesce(sum(coalesce(gross_amount,amount)),0) FROM public.donations WHERE status='verified'),
    expense_record_count=(SELECT count(*)::integer FROM public.expenses),
    approved_expense_record_count=(SELECT count(*)::integer FROM public.expenses WHERE status='approved'),
    updated_at=now()
WHERE id=true;
