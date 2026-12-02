alter table public.donations
  add column if not exists fund_grant_application_id uuid
  references public.fund_grant_applications(id) on delete set null;

create index if not exists donations_fund_grant_application_id_idx
  on public.donations(fund_grant_application_id)
  where fund_grant_application_id is not null;

comment on column public.donations.fund_grant_application_id is
  'Founder-assigned link to an approved Fund Grant appeal; set only during verified donation review.';
