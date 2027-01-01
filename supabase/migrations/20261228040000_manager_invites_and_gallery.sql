-- 1. Managers are invited by email, not by a shared manager link. An invite works only
--    for the Synoh account with that email, once, for 7 days. A forwarded invite is
--    useless to anyone else. The manager link is gone.
-- 2. A company's photos become a gallery: each photo has an optional caption, so a
--    company can show its office, team, treks or reviews.

-- ---------------------------------------------------------------------------
-- manager invites
-- ---------------------------------------------------------------------------

drop function public.join_company(text);
drop function public.reset_manager_link(uuid);
drop function public.company_private(uuid);
alter table public.companies drop column manager_token;

create function public.company_private(p_company uuid) returns table (registration text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (is_company_manager(p_company) or is_staff()) then raise exception 'Only the company''s managers can do this'; end if;
  return query select c.registration from companies c where c.id = p_company;
end $$;

create table public.company_invites (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies (id) on delete cascade,
  email text not null check (email = lower(email) and email like '%_@_%.__%' and char_length(email) <= 254),
  token text not null unique default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  invited_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_by uuid references auth.users (id) on delete set null,
  accepted_at timestamptz,
  cancelled_at timestamptz
);
create unique index company_invites_one_open on public.company_invites (company_id, email)
  where accepted_at is null and cancelled_at is null;

alter table public.company_invites enable row level security;
create policy "managers see their invites" on public.company_invites for select using (public.is_company_manager(company_id));
revoke all on public.company_invites from anon, authenticated;
-- Never the token: it only travels in the email.
grant select (id, company_id, email, invited_by, created_at, expires_at, accepted_at, cancelled_at) on public.company_invites to authenticated;

/** A manager invites someone by email. The email holds the only copy of the link. */
create function public.invite_manager(p_company uuid, p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare
  addr text := lower(btrim(coalesce(p_email, '')));
  c companies%rowtype;
  inviter text;
  tok text;
  existing uuid;
  app text := coalesce(setting('app_url'), 'https://synoh.app');
begin
  perform require_manager(p_company);
  if addr !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' or char_length(addr) > 254 then raise exception 'Check the email address.'; end if;
  select * into c from companies where id = p_company;
  select id into existing from auth.users where lower(email) = addr;
  if existing is not null and exists (select 1 from company_managers where company_id = p_company and user_id = existing) then
    raise exception 'They are already a manager.';
  end if;
  if (select count(*) from company_invites where invited_by = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    raise exception 'That''s a lot of invites today. Try again tomorrow.';
  end if;
  -- A new invite to the same email replaces the old one.
  update company_invites set cancelled_at = now()
  where company_id = p_company and email = addr and accepted_at is null and cancelled_at is null;
  insert into company_invites (company_id, email, invited_by) values (p_company, addr, auth.uid()) returning token into tok;

  select coalesce(nullif(name, ''), 'A manager') into inviter from profiles where id = auth.uid();
  insert into email_outbox (kind, to_email, subject, body)
  values ('notice', addr, left(coalesce(inviter, 'A manager') || ' invited you to manage ' || c.name || ' on Synoh', 200),
    coalesce(inviter, 'A manager') || ' asked you to help run ' || c.name || E' on Synoh: post its treks, add its guides, and offer guides and porters to treks.\n\n'
    || 'Accept the invite: ' || app || '/company/join/' || tok || E'\n\n'
    || E'Sign in with this email address to accept. The invite works once and runs out in 7 days.\n'
    || E'If you weren''t expecting it, ignore this email.');
  if existing is not null then
    perform notify(existing, 'company', null, left(coalesce(inviter, 'A manager') || ' invited you to manage ' || c.name, 200),
                   'Open the link in the email we sent you to accept.');
  end if;
end $$;

create function public.cancel_manager_invite(p_invite bigint) returns void
language plpgsql security definer set search_path = public as $$
declare i company_invites%rowtype;
begin
  select * into i from company_invites where id = p_invite;
  if not found or not is_company_manager(i.company_id) then raise exception 'Invite not found'; end if;
  update company_invites set cancelled_at = now() where id = p_invite and accepted_at is null and cancelled_at is null;
end $$;

/** What the invite page shows: which company, and whether the invite still works. The email is half hidden. */
create function public.manager_invite(p_token text)
returns table (state text, company_name text, company_slug text, email_hint text)
language plpgsql stable security definer set search_path = public as $$
declare
  i company_invites%rowtype;
  c companies%rowtype;
begin
  select * into i from company_invites where token = p_token;
  if not found then return query select 'missing'::text, null::text, null::text, null::text; return; end if;
  select * into c from companies where id = i.company_id;
  return query select
    case when i.accepted_at is not null then 'used'
         when i.cancelled_at is not null or c.removed_at is not null then 'cancelled'
         when i.expires_at < now() then 'expired'
         else 'ready' end,
    c.name, c.slug,
    left(split_part(i.email, '@', 1), 2) || '•••@' || split_part(i.email, '@', 2);
end $$;

/** Accept an invite. Only the account whose email it was sent to can. */
create function public.accept_manager_invite(p_token text) returns text
language plpgsql security definer set search_path = public as $$
declare
  i company_invites%rowtype;
  c companies%rowtype;
  me text;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  select * into i from company_invites where token = p_token for update;
  if not found then raise exception 'This invite doesn''t exist.'; end if;
  select * into c from companies where id = i.company_id;
  if i.accepted_at is not null then raise exception 'This invite was already used.'; end if;
  if i.cancelled_at is not null or c.removed_at is not null then raise exception 'This invite was cancelled. Ask the company for a new one.'; end if;
  if i.expires_at < now() then raise exception 'This invite ran out. Ask the company for a new one.'; end if;
  select lower(email) into me from auth.users where id = auth.uid();
  if me is distinct from i.email then
    raise exception 'This invite is for a different email. Sign in with the email it was sent to.';
  end if;
  if standing(auth.uid()) <> 'ok' then raise exception 'You cannot do this right now.'; end if;
  insert into company_managers (company_id, user_id) values (i.company_id, auth.uid()) on conflict do nothing;
  update company_invites set accepted_at = now(), accepted_by = auth.uid() where id = i.id;
  return c.slug;
end $$;

revoke execute on function public.company_private(uuid), public.invite_manager(uuid, text), public.cancel_manager_invite(bigint),
  public.manager_invite(text), public.accept_manager_invite(text) from public, anon;
grant execute on function public.company_private(uuid), public.invite_manager(uuid, text), public.cancel_manager_invite(bigint),
  public.accept_manager_invite(text) to authenticated;
grant execute on function public.manager_invite(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- photo gallery
-- ---------------------------------------------------------------------------

drop function public.set_company_media(uuid, text, text[], text);
revoke select (photos) on public.companies from anon, authenticated;
alter table public.companies drop column photos;
-- [{ "url": "...", "caption": "Our office in Thamel" }], up to 8.
alter table public.companies add column gallery jsonb not null default '[]'
  check (jsonb_typeof(gallery) = 'array' and jsonb_array_length(gallery) <= 8);
grant select (gallery) on public.companies to anon, authenticated;

/** Managers set the logo, gallery and social page. Only Synoh uploads and https links are taken. */
create function public.set_company_media(p_company uuid, p_logo text, p_gallery jsonb, p_social text) returns void
language plpgsql security definer set search_path = public as $$
declare
  upload constant text := '^https?://[^/]+/storage/v1/object/public/covers/[^?#]+$';
  item jsonb;
  clean jsonb := '[]';
  social text := nullif(btrim(coalesce(p_social, '')), '');
begin
  perform require_manager(p_company);
  if p_logo is not null and p_logo !~ upload then raise exception 'Upload the logo here.'; end if;
  if jsonb_typeof(coalesce(p_gallery, '[]')) <> 'array' then raise exception 'Check the photos.'; end if;
  if jsonb_array_length(coalesce(p_gallery, '[]')) > 8 then raise exception 'Up to 8 photos.'; end if;
  for item in select * from jsonb_array_elements(coalesce(p_gallery, '[]')) loop
    if coalesce(item ->> 'url', '') !~ upload then raise exception 'Upload the photos here.'; end if;
    if char_length(coalesce(item ->> 'caption', '')) > 120 then raise exception 'Keep each caption under 120 characters.'; end if;
    clean := clean || jsonb_build_array(jsonb_build_object('url', item ->> 'url', 'caption', btrim(coalesce(item ->> 'caption', ''))));
  end loop;
  if social is not null and (social !~ '^https://' or char_length(social) > 200) then
    raise exception 'Start the social page link with https://';
  end if;
  update companies set logo_url = p_logo, gallery = clean, social_url = social where id = p_company;
end $$;

revoke execute on function public.set_company_media(uuid, text, jsonb, text) from public, anon;
grant execute on function public.set_company_media(uuid, text, jsonb, text) to authenticated;
