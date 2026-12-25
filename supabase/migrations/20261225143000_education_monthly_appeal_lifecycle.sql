-- Monthly English-speaking education appeal lifecycle.
-- One row per India Standard Time month; new periods are pending until Founder approval.
create table if not exists public.education_monthly_appeals (
  month text primary key check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  target_amount numeric(12,2) not null default 7000 check (target_amount = 7000),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_at timestamptz,
  review_note text
);

alter table public.education_monthly_appeals enable row level security;
revoke all on table public.education_monthly_appeals from anon, authenticated;

-- Preserve the currently public legacy appeal period. Future periods are created as pending.
insert into public.education_monthly_appeals(month,target_amount,status)
values (to_char(now() at time zone 'Asia/Kolkata','YYYY-MM'),7000,'approved')
on conflict (month) do nothing;

comment on table public.education_monthly_appeals is
  'Founder-reviewed monthly approval state for Maratha Aashram English-speaking classes; verified contributions remain in the existing donations ledger.';
