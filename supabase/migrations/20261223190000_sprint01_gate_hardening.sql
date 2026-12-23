-- Sprint 01 candidate: requires existing gate foundation. Do not apply to hosted Welfare without approval.
begin;
do $
begin
 if to_regclass('public.vf_admin_pin') is null
 or to_regclass('private.vf_founder_gate_sessions') is null
 or to_regclass('private.veganfarm_team_gate_config') is null
 or to_regclass('private.veganfarm_team_gate_sessions') is null
 or to_regprocedure('public.vf_founder_gate_verify(text,text,text)') is null
 or to_regprocedure('public.vf_founder_case_review(text,uuid,jsonb)') is null
 or to_regprocedure('public.vf_team_gate_verify(text,text,text)') is null then
 raise exception 'Sprint 01 requires original Founder, Team and case review SQL foundations';
 end if;
end $;
create or replace function public.vf_founder_gate_verify(p_pin text, p_token_hash text, p_ip_hash text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  failures integer;
  matched boolean := false;
begin
  if p_pin is null or length(p_pin) > 100
     or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}create or replace function public.vf_founder_pin_change(p_new_pin text)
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
 if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}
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
revoke all on function public.vf_founder_gate_verify(text,text,text), public.vf_team_gate_revoke(text), public.vf_team_gate_session_valid(text), public.vf_founder_pin_change(text), public.vf_founder_case_review(text,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.vf_founder_gate_verify(text,text,text), public.vf_team_gate_revoke(text), public.vf_team_gate_session_valid(text), public.vf_founder_pin_change(text), public.vf_founder_case_review(text,uuid,jsonb) to service_role;
revoke all on function private.vf_team_config_invalidate() from public, anon, authenticated;
commit;

     or p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}create or replace function public.vf_founder_pin_change(p_new_pin text)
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
revoke all on function public.vf_founder_gate_verify(text,text,text), public.vf_team_gate_revoke(text), public.vf_team_gate_session_valid(text), public.vf_founder_pin_change(text), public.vf_founder_case_review(text,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.vf_founder_gate_verify(text,text,text), public.vf_team_gate_revoke(text), public.vf_team_gate_session_valid(text), public.vf_founder_pin_change(text), public.vf_founder_case_review(text,uuid,jsonb) to service_role;
revoke all on function private.vf_team_config_invalidate() from public, anon, authenticated;
commit;
 then
    return false;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_ip_hash));
  delete from private.vf_founder_gate_attempts
    where attempted_at < now() - interval '24 hours';
  delete from private.vf_founder_gate_sessions where expires_at < now();
  select count(*)::integer into failures
    from private.vf_founder_gate_attempts
    where ip_hash = p_ip_hash
      and succeeded = false
      and attempted_at > now() - interval '15 minutes';
  if failures >= 5 then return false; end if;
  perform 1 from public.vf_admin_pin where id=true for share;
  if not found then return false; end if;
  matched := public.vf_check_founder_pin(p_pin);
  insert into private.vf_founder_gate_attempts(ip_hash, succeeded)
    values (p_ip_hash, matched);
  if matched then
    insert into private.vf_founder_gate_sessions(token_hash, ip_hash, expires_at)
      values (p_token_hash, p_ip_hash, now() + interval '8 hours')
      on conflict (token_hash) do update
        set ip_hash = excluded.ip_hash, created_at = now(), expires_at = excluded.expires_at;
  end if;
  return matched;
end;
$function$;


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
revoke all on function public.vf_founder_gate_verify(text,text,text), public.vf_team_gate_revoke(text), public.vf_team_gate_session_valid(text), public.vf_founder_pin_change(text), public.vf_founder_case_review(text,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.vf_founder_gate_verify(text,text,text), public.vf_team_gate_revoke(text), public.vf_team_gate_session_valid(text), public.vf_founder_pin_change(text), public.vf_founder_case_review(text,uuid,jsonb) to service_role;
revoke all on function private.vf_team_config_invalidate() from public, anon, authenticated;
commit;
 then return false; end if;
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
revoke all on function public.vf_founder_gate_verify(text,text,text), public.vf_team_gate_revoke(text), public.vf_team_gate_session_valid(text), public.vf_founder_pin_change(text), public.vf_founder_case_review(text,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.vf_founder_gate_verify(text,text,text), public.vf_team_gate_revoke(text), public.vf_team_gate_session_valid(text), public.vf_founder_pin_change(text), public.vf_founder_case_review(text,uuid,jsonb) to service_role;
revoke all on function private.vf_team_config_invalidate() from public, anon, authenticated;
commit;

     or p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}create or replace function public.vf_founder_pin_change(p_new_pin text)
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
revoke all on function public.vf_founder_gate_verify(text,text,text), public.vf_team_gate_revoke(text), public.vf_team_gate_session_valid(text), public.vf_founder_pin_change(text), public.vf_founder_case_review(text,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.vf_founder_gate_verify(text,text,text), public.vf_team_gate_revoke(text), public.vf_team_gate_session_valid(text), public.vf_founder_pin_change(text), public.vf_founder_case_review(text,uuid,jsonb) to service_role;
revoke all on function private.vf_team_config_invalidate() from public, anon, authenticated;
commit;
 then
    return false;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_ip_hash));
  delete from private.vf_founder_gate_attempts
    where attempted_at < now() - interval '24 hours';
  delete from private.vf_founder_gate_sessions where expires_at < now();
  select count(*)::integer into failures
    from private.vf_founder_gate_attempts
    where ip_hash = p_ip_hash
      and succeeded = false
      and attempted_at > now() - interval '15 minutes';
  if failures >= 5 then return false; end if;
  perform 1 from public.vf_admin_pin where id=true for share;
  if not found then return false; end if;
  matched := public.vf_check_founder_pin(p_pin);
  insert into private.vf_founder_gate_attempts(ip_hash, succeeded)
    values (p_ip_hash, matched);
  if matched then
    insert into private.vf_founder_gate_sessions(token_hash, ip_hash, expires_at)
      values (p_token_hash, p_ip_hash, now() + interval '8 hours')
      on conflict (token_hash) do update
        set ip_hash = excluded.ip_hash, created_at = now(), expires_at = excluded.expires_at;
  end if;
  return matched;
end;
$function$;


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
revoke all on function public.vf_founder_gate_verify(text,text,text), public.vf_team_gate_revoke(text), public.vf_team_gate_session_valid(text), public.vf_founder_pin_change(text), public.vf_founder_case_review(text,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.vf_founder_gate_verify(text,text,text), public.vf_team_gate_revoke(text), public.vf_team_gate_session_valid(text), public.vf_founder_pin_change(text), public.vf_founder_case_review(text,uuid,jsonb) to service_role;
revoke all on function private.vf_team_config_invalidate() from public, anon, authenticated;
commit;
