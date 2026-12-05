-- Signing in with Google. Google hands over a name, and the old rule copied it straight into the
-- profile, which made the account look finished and skipped the set-up page (country, experience,
-- the 18+ and terms tick). Only keep a name that came with an email sign-up; everyone else starts
-- with an empty profile and fills it in on /welcome, where the Google name is offered as a start.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name, country)
  values (
    new.id,
    case when coalesce(new.raw_app_meta_data ->> 'provider', 'email') = 'email'
      then coalesce(new.raw_user_meta_data ->> 'name', '') else '' end,
    nullif(new.raw_user_meta_data ->> 'country', '')
  );
  return new;
end $$;
