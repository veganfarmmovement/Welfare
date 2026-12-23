-- Run only against a disposable database with original foundations and sprint migration.
\set ON_ERROR_STOP on
begin;
do $$
declare t text:=repeat('a',64); ip text:=repeat('b',64);
begin
 if has_function_privilege('anon','public.vf_team_gate_revoke(text)','EXECUTE') or has_function_privilege('authenticated','public.vf_founder_case_review(text,uuid,jsonb)','EXECUTE') then raise exception 'Unexpected privileged grant'; end if;
 if not has_function_privilege('service_role','public.vf_team_gate_revoke(text)','EXECUTE') then raise exception 'Missing service grant'; end if;
 insert into private.veganfarm_team_gate_config(id,code_hash,enabled,updated_at) values(true,'synthetic-test-hash',true,now()-interval '1 hour') on conflict(id) do update set enabled=true,code_hash='synthetic-test-hash';
 insert into private.veganfarm_team_gate_sessions(token_hash,ip_hash,expires_at) values(t,ip,now()+interval '1 hour');
 if not public.vf_team_gate_session_valid(t) then raise exception 'Valid Team token rejected'; end if;
 update private.veganfarm_team_gate_sessions set expires_at=now()-interval '1 second' where token_hash=t;
 if public.vf_team_gate_session_valid(t) then raise exception 'Expired Team token accepted'; end if;
 update private.veganfarm_team_gate_sessions set expires_at=now()+interval '1 hour' where token_hash=t;
 if not public.vf_team_gate_revoke(t) then raise exception 'Revocation RPC failed'; end if;
 if public.vf_team_gate_session_valid(t) then raise exception 'Revoked token remains valid'; end if;
 insert into private.veganfarm_team_gate_sessions(token_hash,ip_hash,expires_at) values(t,ip,now()+interval '1 hour');
 update private.veganfarm_team_gate_config set enabled=false where id=true;
 if public.vf_team_gate_session_valid(t) then raise exception 'Disabled gate accepted'; end if;
 update private.veganfarm_team_gate_config set enabled=true where id=true;
 if public.vf_team_gate_session_valid(t) then raise exception 'Old token revived'; end if;
 insert into private.veganfarm_team_gate_sessions(token_hash,ip_hash,expires_at) values(t,ip,now()+interval '1 hour');
 update private.veganfarm_team_gate_config set code_hash='synthetic-rotated-hash' where id=true;
 if public.vf_team_gate_session_valid(t) then raise exception 'Rotated token accepted'; end if;
 if public.vf_team_gate_revoke('invalid') then raise exception 'Malformed token accepted'; end if;
  update private.veganfarm_team_gate_config set code_hash=extensions.crypt('synthetic-team-code',extensions.gen_salt('bf')),enabled=true where id=true;
 if not public.vf_team_gate_verify('synthetic-team-code',t,ip) then raise exception 'Team login failed'; end if;
 if not public.vf_team_gate_session_valid(t) then raise exception 'Issued session invalid'; end if;
 perform public.vf_team_gate_revoke(t);
 if public.vf_team_gate_session_valid(t) then raise exception 'Logged out session accepted'; end if;
 insert into public.vf_admin_pin(id,pin_hash,updated_at) values(true,extensions.crypt('synthetic-founder-old',extensions.gen_salt('bf')),now()) on conflict(id) do update set pin_hash=excluded.pin_hash,updated_at=excluded.updated_at;
 if not public.vf_founder_gate_verify('synthetic-founder-old',t,ip) then raise exception 'Founder login failed'; end if;
 if not public.vf_founder_pin_change('synthetic-founder-new') then raise exception 'Founder rotation failed'; end if;
 if public.vf_founder_gate_session_valid(t) then raise exception 'Founder session survived rotation'; end if;
 if public.vf_founder_gate_verify('synthetic-founder-old',t,ip) then raise exception 'Old Founder code accepted'; end if;
 if not public.vf_founder_gate_verify('synthetic-founder-new',t,ip) then raise exception 'New Founder code rejected'; end if;
end $$;
rollback;
