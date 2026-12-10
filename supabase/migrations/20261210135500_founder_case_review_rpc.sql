-- Allow only the authenticated Founder-session backend to change rescue publication/targets.
-- The Edge Function validates the opaque Founder session hash before invoking this RPC.

create or replace function public.guard_case()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not private.is_founder()
     and coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and coalesce(current_setting('app.vf_founder_case_review', true), '') <> 'true'
     and (NEW.publication is distinct from OLD.publication
          or NEW.target_amount is distinct from OLD.target_amount) then
    raise exception 'Only the Founder can publish a case or set its target';
  end if;
  return NEW;
end;
$function$;

create or replace function public.vf_founder_case_review(
  p_token_hash text,
  p_case_id uuid,
  p_patch jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  updated_case public.rescue_cases;
begin
  if p_token_hash is null
     or p_token_hash !~ '^[0-9a-f]{64}$'
     or not coalesce(public.vf_founder_gate_session_valid(p_token_hash), false) then
    raise exception 'Founder session expired. Sign in again.' using errcode = '42501';
  end if;

  if p_patch is null or pg_catalog.jsonb_typeof(p_patch) <> 'object' then
    raise exception 'Invalid case review patch.';
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_object_keys(p_patch) as supplied(key)
    where supplied.key <> all (array[
      'publication','publication_status','target_amount','fundraising_target',
      'status','treatment_status','extra','photo_url','review_note',
      'urgent','is_urgent','updated_at'
    ]::text[])
  ) then
    raise exception 'Case review contains an unsupported field.';
  end if;

  perform pg_catalog.set_config('app.vf_founder_case_review', 'true', true);

  update public.rescue_cases
  set publication = case when p_patch ? 'publication' then p_patch->>'publication' else publication end,
      publication_status = case when p_patch ? 'publication_status' then p_patch->>'publication_status' else publication_status end,
      target_amount = case when p_patch ? 'target_amount' then (p_patch->>'target_amount')::numeric else target_amount end,
      fundraising_target = case when p_patch ? 'fundraising_target' then (p_patch->>'fundraising_target')::numeric else fundraising_target end,
      status = case when p_patch ? 'status' then p_patch->>'status' else status end,
      treatment_status = case when p_patch ? 'treatment_status' then p_patch->>'treatment_status' else treatment_status end,
      extra = case when p_patch ? 'extra' then p_patch->'extra' else extra end,
      photo_url = case when p_patch ? 'photo_url' then p_patch->>'photo_url' else photo_url end,
      review_note = case when p_patch ? 'review_note' then p_patch->>'review_note' else review_note end,
      urgent = case when p_patch ? 'urgent' then (p_patch->>'urgent')::boolean else urgent end,
      is_urgent = case when p_patch ? 'is_urgent' then (p_patch->>'is_urgent')::boolean else is_urgent end,
      updated_at = now()
  where id = p_case_id
  returning * into updated_case;

  if not found then
    raise exception 'Case not found.' using errcode = 'P0002';
  end if;

  return pg_catalog.to_jsonb(updated_case);
end;
$function$;

revoke all on function public.vf_founder_case_review(text, uuid, jsonb) from public, anon;
grant execute on function public.vf_founder_case_review(text, uuid, jsonb) to authenticated, service_role;
