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
 if not public.vf_team_gate_revoke(t) or public.vf_team_gate_session_valid(t) then raise exception 'Revocation failed'; end if;
 insert into private.veganfarm_team_gate_sessions(token_hash,ip_hash,expires_at) values(t,ip,now()+interval '1 hour');
 update private.veganfarm_team_gate_config set enabled=false where id=true;
 if public.vf_team_gate_session_valid(t) then raise exception 'Disabled gate accepted'; end if;
 update private.veganfarm_team_gate_config set enabled=true where id=true;
 if public.vf_team_gate_session_valid(t) then raise exception 'Old token revived'; end if;
 insert into private.veganfarm_team_gate_sessions(token_hash,ip_hash,expires_at) values(t,ip,now()+interval '1 hour');
 update private.veganfarm_team_gate_config set code_hash='synthetic-rotated-hash' where id=true;
 if public.vf_team_gate_session_valid(t) then raise exception 'Rotated token accepted'; end if;
 if public.vf_team_gate_revoke('invalid') then raise exception 'Malformed token accepted'; end if;
end $$;
rollback;
