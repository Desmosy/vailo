-- When someone ticked "I'm 18 or older and agree to the Terms and Privacy"
-- at sign-up. Set by accept_terms() with the server's clock, once: accepting
-- again keeps the first time. Private like the rest of profile_private.

alter table public.profile_private add column terms_accepted_at timestamptz;

create function public.accept_terms()
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  insert into profile_private (id, terms_accepted_at) values (auth.uid(), now())
  on conflict (id) do update
    set terms_accepted_at = coalesce(profile_private.terms_accepted_at, excluded.terms_accepted_at);
end $$;

revoke execute on function public.accept_terms() from anon, public;
grant execute on function public.accept_terms() to authenticated;
