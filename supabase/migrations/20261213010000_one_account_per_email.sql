-- One account per mailbox.
--
-- Supabase already refuses a second account with exactly the same email. It does not catch
-- the easy ways round that: a "+tag" before the @ (maya+2@gmail.com), or dots in a Gmail
-- name (m.aya@gmail.com), which all land in the same inbox. This compares the mailbox
-- behind the address instead, and turns away throwaway inboxes.
--
-- Auth calls hook_before_user_created before it creates any user, by email or by Google.
-- It is switched on in config.toml locally and under Auth Hooks on the hosted project.

create function public.canonical_email(p_email text) returns text
language sql immutable set search_path = public as $$
  with parts as (
    select split_part(lower(btrim(p_email)), '@', 1) as name,
           split_part(lower(btrim(p_email)), '@', 2) as host
  )
  select case
    when host in ('gmail.com', 'googlemail.com')
      then replace(split_part(name, '+', 1), '.', '') || '@gmail.com'
    else split_part(name, '+', 1) || '@' || host
  end
  from parts;
$$;

create function public.hook_before_user_created(event jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  asked text := lower(btrim(event -> 'user' ->> 'email'));
  host text := split_part(asked, '@', 2);
begin
  if asked is null or asked = '' then return '{}'::jsonb; end if;

  if host in (
    'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'sharklasers.com', '10minutemail.com',
    'tempmail.com', 'temp-mail.org', 'yopmail.com', 'trashmail.com', 'getnada.com', 'dispostable.com',
    'throwawaymail.com', 'maildrop.cc', 'fakeinbox.com', 'mohmal.com', 'emailondeck.com', 'tempail.com'
  ) then
    return jsonb_build_object('error', jsonb_build_object('http_code', 422,
      'message', 'Use an email address you keep. Throwaway inboxes can''t be used here.'));
  end if;

  if exists (select 1 from auth.users u where u.email is not null and canonical_email(u.email) = canonical_email(asked)) then
    return jsonb_build_object('error', jsonb_build_object('http_code', 422,
      'message', 'That email already has an account. Sign in instead.'));
  end if;

  return '{}'::jsonb;
end $$;

revoke execute on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
grant execute on function public.canonical_email(text) to supabase_auth_admin;
