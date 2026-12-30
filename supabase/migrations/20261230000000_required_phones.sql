-- Phone numbers that look real, and the fields a company must fill in.
--
--   phone_ok(text)          true for a number that looks real. Nepal (+977, or no
--                           code at all): a mobile is 10 digits starting 96, 97 or
--                           98; a landline is an area code and number, 8 digits
--                           (a leading 0 is allowed). Any other country code:
--                           6 to 12 digits.
--   create_company,
--   update_company          a company needs its name, phone and registration number.
--   register_as_guide       a guide adding their licence needs their phone.
--   company_add_guide       a company adding a guide who is new to Synoh needs the
--                           guide's phone. A guide already on Synoh keeps their own.
--   company_offer_porters   the contact the Host calls needs a real phone.
--
-- Existing rows are not touched: production has no guides yet, and a company
-- without a phone is asked for one the next time it saves its details.

create function public.phone_ok(p text) returns boolean
language sql immutable set search_path = public as $$
  select case
    when p is null or btrim(p) = '' then false
    -- "+977 9812345678" as the phone box saves it, or a bare Nepali number.
    when btrim(p) ~ '^\+977(\s|$)' or btrim(p) !~ '^\+' then
      regexp_replace(regexp_replace(btrim(p), '^\+977', ''), '[\s().-]', '', 'g') ~ '^(9[678][0-9]{8}|0?[1-8][0-9]{7})$'
    when btrim(p) ~ '^\+[0-9]{1,4}\s' then
      regexp_replace(substring(btrim(p) from '^\+[0-9]{1,4}\s(.*)$'), '[\s().-]', '', 'g') ~ '^[0-9]{6,12}$'
    else false
  end
$$;

grant execute on function public.phone_ok(text) to anon, authenticated;

create or replace function public.create_company(p_name text, p_about text, p_phone text, p_website text, p_registration text)
returns table (id uuid, slug text)
language plpgsql security definer set search_path = public as $$
declare
  base text := company_slug(p_name);
  s text;
  n int := 1;
  new_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if standing(auth.uid()) <> 'ok' then raise exception 'You cannot do this right now.'; end if;
  perform check_company_fields(p_name, p_phone, p_registration);
  if char_length(base) < 3 then base := base || '-treks'; end if;
  if (select count(*) from company_managers where user_id = auth.uid()) >= 5 then
    raise exception 'You already manage 5 companies.';
  end if;
  s := base;
  while exists (select 1 from companies c where c.slug = s) loop
    n := n + 1;
    s := base || '-' || n;
  end loop;
  insert into companies (slug, name, about, phone, website, registration, created_by)
  values (s, btrim(p_name), coalesce(p_about, ''), btrim(p_phone), nullif(btrim(coalesce(p_website, '')), ''),
          btrim(p_registration), auth.uid())
  returning companies.id into new_id;
  insert into company_managers (company_id, user_id) values (new_id, auth.uid());
  return query select new_id, s;
end $$;

create or replace function public.update_company(p_company uuid, p_name text, p_about text, p_phone text, p_website text, p_registration text)
returns void
language plpgsql security definer set search_path = public as $$
declare old companies%rowtype;
begin
  perform require_manager(p_company);
  perform check_company_fields(p_name, p_phone, p_registration);
  select * into old from companies where id = p_company for update;
  update companies
  set name = btrim(p_name), about = coalesce(p_about, ''), phone = btrim(p_phone),
      website = nullif(btrim(coalesce(p_website, '')), ''), registration = btrim(p_registration),
      -- A new name or registration has to be checked again.
      verified_at = case when btrim(p_name) <> old.name or btrim(p_registration) <> old.registration
                         then null else old.verified_at end
  where id = p_company;
end $$;

-- The fields every company fills in. Says what is missing, one at a time.
create function public.check_company_fields(p_name text, p_phone text, p_registration text) returns void
language plpgsql immutable set search_path = public as $$
begin
  if char_length(btrim(coalesce(p_name, ''))) < 2 then raise exception 'Add your company''s name.'; end if;
  if coalesce(btrim(p_phone), '') = '' then raise exception 'Add a phone number Hosts can call.'; end if;
  if not phone_ok(p_phone) then raise exception 'That phone number does not look right. Check the country code and the number.'; end if;
  if char_length(btrim(coalesce(p_registration, ''))) < 2 then raise exception 'Add your registration number.'; end if;
end $$;

revoke execute on function public.check_company_fields(text, text, text) from public, anon, authenticated;

create or replace function public.register_as_guide(p_licence text, p_name text, p_phone text default '', p_gender text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  lic text := upper(btrim(coalesce(p_licence, '')));
  g guides%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if char_length(lic) < 3 then raise exception 'Enter your licence number.'; end if;
  if exists (select 1 from guides where profile_id = auth.uid()) then
    raise exception 'Your account already has a guide licence.';
  end if;

  -- A licence already on Synoh (added by a host, or by Staff) is linked to an
  -- account only by Staff, after they've checked it belongs to that person.
  if exists (select 1 from guides where licence_number = lic) then
    raise exception 'This licence number is already on Synoh. Contact us and we''ll link it to your account.';
  end if;
  if coalesce(btrim(p_phone), '') = '' then raise exception 'Add your phone number.'; end if;
  if not phone_ok(p_phone) then raise exception 'That phone number does not look right. Check the country code and the number.'; end if;

  insert into guides (licence_number, name, gender, profile_id, created_by)
  values (lic, btrim(p_name), p_gender, auth.uid(), auth.uid())
  returning * into g;

  insert into guide_contacts (guide_id, phone) values (g.id, btrim(p_phone))
  on conflict (guide_id) do update set phone = excluded.phone;
  return g.id;
end $$;

create or replace function public.company_add_guide(p_company uuid, p_licence text, p_name text, p_phone text, p_gender text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  lic text := upper(btrim(p_licence));
  g guides%rowtype;
  c companies%rowtype;
begin
  perform require_manager(p_company);
  select * into c from companies where id = p_company;
  select * into g from guides where licence_number = lic;
  if not found then
    -- New to Synoh: the company tells us who they are and how to reach them.
    if char_length(btrim(coalesce(p_name, ''))) < 2 then raise exception 'Add the guide''s name as it is on the licence.'; end if;
    if coalesce(btrim(p_phone), '') = '' then raise exception 'Add the guide''s phone number.'; end if;
    if not phone_ok(p_phone) then raise exception 'That phone number does not look right. Check the country code and the number.'; end if;
    insert into guides (licence_number, name, gender, created_by)
    values (lic, btrim(p_name), nullif(p_gender, ''), auth.uid())
    returning * into g;
    insert into guide_contacts (guide_id, phone) values (g.id, btrim(p_phone));
  end if;
  if g.licence_status = 'rejected' then raise exception 'We could not confirm this guide''s licence.'; end if;
  insert into company_guides (company_id, guide_id, added_by) values (p_company, g.id, auth.uid())
  on conflict do nothing;
  if g.profile_id is not null and g.profile_id <> auth.uid() then
    perform notify(g.profile_id, 'company', null, left(c.name || ' added you as one of their guides', 200),
      'Open your guide page to confirm, or to say no.');
  elsif g.profile_id = auth.uid() then
    update company_guides set confirmed_at = now() where company_id = p_company and guide_id = g.id;
  end if;
  return g.id;
end $$;

create or replace function public.company_offer_porters(p_company uuid, p_request bigint, p_porters int, p_contact_name text,
  p_contact_phone text, p_rate int, p_note text) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  r porter_requests%rowtype;
  e events%rowtype;
  new_id bigint;
begin
  perform require_manager(p_company);
  select * into r from porter_requests where id = p_request for update;
  if not found or r.status <> 'open' then raise exception 'This request is no longer open.'; end if;
  select * into e from events where id = r.event_id;
  if not can_see_event(e.host_id, e.id) then raise exception 'This request is no longer open.'; end if;
  if char_length(btrim(coalesce(p_contact_name, ''))) < 2 then raise exception 'Add who the Host should call.'; end if;
  if not phone_ok(p_contact_phone) then raise exception 'That phone number does not look right. Check the country code and the number.'; end if;
  if exists (select 1 from porter_offers where request_id = p_request and company_id = p_company and status = 'open') then
    raise exception 'Your company already offered porters for this trek.';
  end if;
  insert into porter_offers (request_id, company_id, porters, contact_name, contact_phone, rate_usd, note, created_by)
  values (p_request, p_company, p_porters, btrim(p_contact_name), btrim(p_contact_phone), p_rate, coalesce(btrim(p_note), ''), auth.uid())
  returning id into new_id;
  perform notify(e.host_id, 'company', e.id,
    left((select name from companies where id = p_company) || ' offered porters for ' || e.title, 200),
    'Open the trek to see the offer.');
  return new_id;
end $$;
