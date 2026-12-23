-- Sprint 01 candidate: requires existing gate foundation. Do not apply to hosted Welfare without approval.
begin;
create or replace function public.vf_founder_pin_change(p_new_pin text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_new_pin is null or length(p_new_pin) < 8 or length(p_new_pin) > 100 then
    raise exception 'Founder code must be 8 to 100 characters';
  end if;
  update public.vf_admin_pin
  set pin_hash=extensions.crypt(p_new_pin,extensions.gen_salt('bf')),
      updated_at=now()
  where id=true;
  if not found then return false; end if;
  delete from private.vf_founder_gate_sessions;
  return true;
end;
$function$;

create or replace function public.vf_team_gate_session_valid(p_token_hash text)
returns boolean language sql stable security definer set search_path = '' as $$
 select exists(select 1 from private.veganfarm_team_gate_sessions s
 join private.veganfarm_team_gate_config c on c.id=true and c.enabled
 where s.token_hash=p_token_hash and s.expires_at>now() and s.created_at>=c.updated_at);
$$;
create or replace function public.vf_team_gate_revoke(p_token_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
 delete from private.veganfarm_team_gate_sessions where token_hash=p_token_hash;
 return true;
end;
$$;
create or replace function private.vf_team_config_invalidate()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
 if new.code_hash is distinct from old.code_hash or new.enabled is distinct from old.enabled then
   delete from private.veganfarm_team_gate_sessions;
   new.updated_at=now();
 end if;
 return new;
end;
$$;
drop trigger if exists vf_team_config_invalidate on private.veganfarm_team_gate_config;
create trigger vf_team_config_invalidate before update on private.veganfarm_team_gate_config
for each row execute function private.vf_team_config_invalidate();
revoke all on function public.vf_team_gate_revoke(text), public.vf_team_gate_session_valid(text), public.vf_founder_pin_change(text), public.vf_founder_case_review(text,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.vf_team_gate_revoke(text), public.vf_team_gate_session_valid(text), public.vf_founder_pin_change(text), public.vf_founder_case_review(text,uuid,jsonb) to service_role;
revoke all on function private.vf_team_config_invalidate() from public, anon, authenticated;
commit;
