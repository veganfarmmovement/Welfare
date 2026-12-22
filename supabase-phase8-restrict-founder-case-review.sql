-- Restrict the Founder rescue-case review RPC to the server-side service role.
-- The Founder Admin Edge Function validates the server-issued Founder session token
-- before calling this RPC with the service-role client. The function body remains unchanged.
REVOKE EXECUTE ON FUNCTION public.vf_founder_case_review(text, uuid, jsonb) FROM authenticated;
