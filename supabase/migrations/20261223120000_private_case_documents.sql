-- VEGANFARM case-management hardening.
-- Apply only after a separate production review and approval.
-- Supporting evidence is private; public case photos use the dedicated case-photo buckets.

drop policy if exists case_documents_read_public on public.case_documents;

drop policy if exists case_documents_read_authenticated on public.case_documents;
create policy case_documents_read_authenticated
on public.case_documents
for select
to authenticated
using (
  private.is_founder()
  or exists (
    select 1
    from public.rescue_cases rc
    where rc.id = case_documents.case_id
      and rc.submitted_by = auth.uid()
  )
);

drop policy if exists vf_case_documents_public_read on storage.objects;

drop policy if exists case_documents_insert on public.case_documents;
create policy case_documents_insert
on public.case_documents
for insert
to authenticated
with check (
  (
    private.is_founder()
    or exists (
      select 1
      from public.rescue_cases rc
      where rc.id = case_documents.case_id
        and rc.submitted_by = auth.uid()
        and rc.publication in ('draft', 'pending_review')
    )
  )
  and created_by = auth.uid()
  and is_public = false
);

revoke all on table public.public_case_documents from public, anon, authenticated;
revoke all on table public.case_documents from anon;
