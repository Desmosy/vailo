-- Signed-out visitors could not load any trek: the explore query embeds
-- join_requests, and the anon role had no grant on that table, so the whole
-- request failed with "permission denied for table join_requests".
--
-- Row level security still applies. The only select policy on join_requests is
-- "see own or hosted requests", so a signed-out visitor gets zero rows back.
grant select on public.join_requests to anon;
