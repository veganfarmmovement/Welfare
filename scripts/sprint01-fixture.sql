-- Synthetic CI-only subset; not a full historical schema replay.
create role anon;
create role authenticated;
create role service_role;
create schema private;
create schema extensions;
create extension pgcrypto with schema extensions;
create schema storage;
create table storage.buckets(id text primary key,file_size_limit bigint,allowed_mime_types text[]);
create table public.vf_admin_pin(id boolean primary key,pin_hash text not null,updated_at timestamptz not null default now());
create function public.vf_check_founder_pin(p_pin text) returns boolean language sql as $body$
 select coalesce((select extensions.crypt(p_pin,pin_hash)=pin_hash from public.vf_admin_pin where id=true),false);
$body$;
-- Signature-only fixture: case-review behavior is not certified by this test.
create function public.vf_founder_case_review(text,uuid,jsonb) returns jsonb language sql as $body$ select '{}'::jsonb $body$;
