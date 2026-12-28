-- Trekking companies, Porter Requests and Porter Offers.
--
--   companies          a trekking company: a public page, run by one or more managers.
--                      Staff check its registration and give it a tick (verified_at).
--                      An unchecked company can still do everything; Staff can remove one.
--   company_managers   the people who run a company. More join by the company's manager link.
--   company_guides     the Guides a company works with. A Guide can be with several companies
--                      and still work freelance. A company adds a Guide by licence number; a
--                      Guide with an account confirms the link (confirmed_at). Either side ends it.
--   guide_offers.company_id
--                      set when the company, not the Guide, offered the Guide to a trek. Who
--                      sends the offer decides whose it is. The assignment keeps it.
--   events.company_id  a trek the company posted. Its Host is one named person: a manager,
--                      or one of the company's Guides.
--   porter_requests    a Host's ask for a number of Porters for their trek. Companies answer it.
--   porter_offers      a company's answer: how many Porters and who to call. The Host picks one.
--                      Staff step in on any request still open after 48 hours.
--
-- No money moves through Synoh. Writes go through the functions below.

-- ---------------------------------------------------------------------------
-- companies
-- ---------------------------------------------------------------------------

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 60),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  about text not null default '' check (char_length(about) <= 2000),
  phone text not null default '' check (char_length(phone) <= 30),
  website text check (website is null or (website ~ '^https?://' and char_length(website) <= 200)),
  -- Registration Staff checked, e.g. "NTB 1234/074". Private to managers and Staff.
  registration text not null default '' check (char_length(registration) <= 100),
  verified_at timestamptz,
  verified_by uuid references public.profiles (id) on delete set null,
  removed_at timestamptz,
  manager_token text not null default replace(gen_random_uuid()::text, '-', ''),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.company_managers (
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (company_id, user_id)
);
create index company_managers_user_idx on public.company_managers (user_id);

create table public.company_guides (
  company_id uuid not null references public.companies (id) on delete cascade,
  guide_id uuid not null references public.guides (id) on delete cascade,
  confirmed_at timestamptz,
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (company_id, guide_id)
);
create index company_guides_guide_idx on public.company_guides (guide_id);

create function public.is_company_manager(p_company uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from company_managers where company_id = p_company and user_id = auth.uid());
$$;

create function public.manages_any_company() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from company_managers m join companies c on c.id = m.company_id
                 where m.user_id = auth.uid() and c.removed_at is null);
$$;

create function public.require_manager(p_company uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_company_manager(p_company) then raise exception 'Only the company''s managers can do this'; end if;
  if exists (select 1 from companies where id = p_company and removed_at is not null) then
    raise exception 'This company was removed by Synoh.';
  end if;
end $$;

alter table public.companies enable row level security;
alter table public.company_managers enable row level security;
alter table public.company_guides enable row level security;

create policy "companies are public" on public.companies for select
  using (removed_at is null or public.is_staff() or public.is_company_manager(id));
create policy "managers see their team" on public.company_managers for select
  using (public.is_company_manager(company_id) or user_id = auth.uid() or public.is_staff());
-- Public once the Guide confirmed, or when the Guide has no account to confirm with.
create policy "company guides" on public.company_guides for select
  using (
    confirmed_at is not null
    or not exists (select 1 from guides g where g.id = guide_id and g.profile_id is not null)
    or public.is_company_manager(company_id)
    or guide_id = public.my_guide_id()
    or public.is_staff()
  );

revoke all on public.companies, public.company_managers, public.company_guides from anon, authenticated;
grant select (id, slug, name, about, phone, website, verified_at, removed_at, created_at) on public.companies to anon, authenticated;
grant select on public.company_guides to anon, authenticated;
grant select on public.company_managers to authenticated;

/** A company's private details, for its managers and Staff. */
create function public.company_private(p_company uuid) returns table (registration text, manager_token text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (is_company_manager(p_company) or is_staff()) then raise exception 'Only the company''s managers can do this'; end if;
  return query select c.registration, c.manager_token from companies c where c.id = p_company;
end $$;

create function public.company_slug(p_name text) returns text
language sql immutable set search_path = public as $$
  select left(btrim(regexp_replace(lower(p_name), '[^a-z0-9]+', '-', 'g'), '-'), 50);
$$;

/** Make a company. The person who makes it is its first manager. */
create function public.create_company(p_name text, p_about text, p_phone text, p_website text, p_registration text)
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
  values (s, btrim(p_name), coalesce(p_about, ''), coalesce(p_phone, ''), nullif(btrim(coalesce(p_website, '')), ''),
          coalesce(btrim(p_registration), ''), auth.uid())
  returning companies.id into new_id;
  insert into company_managers (company_id, user_id) values (new_id, auth.uid());
  return query select new_id, s;
end $$;

create function public.update_company(p_company uuid, p_name text, p_about text, p_phone text, p_website text, p_registration text)
returns void
language plpgsql security definer set search_path = public as $$
declare old companies%rowtype;
begin
  perform require_manager(p_company);
  select * into old from companies where id = p_company for update;
  update companies
  set name = btrim(p_name), about = coalesce(p_about, ''), phone = coalesce(p_phone, ''),
      website = nullif(btrim(coalesce(p_website, '')), ''), registration = coalesce(btrim(p_registration), ''),
      -- A new name or registration has to be checked again.
      verified_at = case when btrim(p_name) <> old.name or coalesce(btrim(p_registration), '') <> old.registration
                         then null else old.verified_at end
  where id = p_company;
end $$;

/** A new manager link. The old one stops working. */
create function public.reset_manager_link(p_company uuid) returns text
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  perform require_manager(p_company);
  update companies set manager_token = replace(gen_random_uuid()::text, '-', '') where id = p_company
  returning manager_token into t;
  return t;
end $$;

/** Someone the managers sent the manager link to joins as a manager. */
create function public.join_company(p_token text) returns text
language plpgsql security definer set search_path = public as $$
declare c companies%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  select * into c from companies where manager_token = p_token and removed_at is null;
  if not found then raise exception 'This link no longer works. Ask the company for a new one.'; end if;
  if standing(auth.uid()) <> 'ok' then raise exception 'You cannot do this right now.'; end if;
  insert into company_managers (company_id, user_id) values (c.id, auth.uid()) on conflict do nothing;
  return c.slug;
end $$;

/** A manager removes a manager, or leaves. The last manager can't leave. */
create function public.remove_manager(p_company uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_company_manager(p_company) then raise exception 'Only the company''s managers can do this'; end if;
  perform 1 from companies where id = p_company for update;
  if (select count(*) from company_managers where company_id = p_company) <= 1 then
    raise exception 'A company needs at least one manager.';
  end if;
  delete from company_managers where company_id = p_company and user_id = p_user;
end $$;

-- ---------------------------------------------------------------------------
-- the company's Guides
-- ---------------------------------------------------------------------------

/** Add a Guide by licence number. A Guide with no record yet gets one, waiting for Staff to check the licence. */
create function public.company_add_guide(p_company uuid, p_licence text, p_name text, p_phone text, p_gender text)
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
    if char_length(btrim(coalesce(p_name, ''))) < 2 then raise exception 'Add the guide''s name as it is on the licence.'; end if;
    insert into guides (licence_number, name, gender, created_by)
    values (lic, btrim(p_name), nullif(p_gender, ''), auth.uid())
    returning * into g;
    insert into guide_contacts (guide_id, phone) values (g.id, coalesce(p_phone, ''));
  end if;
  if g.licence_status = 'rejected' then raise exception 'We could not confirm this guide''s licence.'; end if;
  insert into company_guides (company_id, guide_id, added_by) values (p_company, g.id, auth.uid())
  on conflict do nothing;
  if g.profile_id is not null and g.profile_id <> auth.uid() then
    perform notify(g.profile_id, 'company', null, left(c.name || ' added you as one of their guides', 200),
      'Open your profile to confirm, or to say no.');
  elsif g.profile_id = auth.uid() then
    update company_guides set confirmed_at = now() where company_id = p_company and guide_id = g.id;
  end if;
  return g.id;
end $$;

/** The Guide confirms a company they work with. */
create function public.confirm_company(p_company uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update company_guides set confirmed_at = coalesce(confirmed_at, now())
  where company_id = p_company and guide_id = my_guide_id();
  if not found then raise exception 'This company has not added you.'; end if;
end $$;

/** Either side ends it: a manager, or the Guide. */
create function public.end_company_guide(p_company uuid, p_guide uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (is_company_manager(p_company) or p_guide = my_guide_id()) then
    raise exception 'Only the company or the guide can do this';
  end if;
  delete from company_guides where company_id = p_company and guide_id = p_guide;
  update guide_offers set status = 'withdrawn', decided_at = now()
  where company_id = p_company and guide_id = p_guide and status = 'open';
end $$;

-- ---------------------------------------------------------------------------
-- company offers of a Guide
-- ---------------------------------------------------------------------------

alter table public.guide_offers add column company_id uuid references public.companies (id) on delete set null;
alter table public.guide_assignments add column company_id uuid references public.companies (id) on delete set null;
create index guide_offers_company_idx on public.guide_offers (company_id, status) where company_id is not null;

alter policy "see own offers" on public.guide_offers
  using (public.is_host(event_id) or guide_id = public.my_guide_id() or public.is_staff()
         or (company_id is not null and public.is_company_manager(company_id)));

/** The company offers one of its Guides to a trek with an open Guide slot. The Host accepts or declines. */
create function public.company_offer_guide(p_company uuid, p_event text, p_guide uuid, p_rate integer default null)
returns bigint
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  g guides%rowtype;
  link company_guides%rowtype;
  new_id bigint;
begin
  perform require_manager(p_company);
  select * into link from company_guides where company_id = p_company and guide_id = p_guide;
  if not found then raise exception 'This guide is not with your company.'; end if;
  select * into g from guides where id = p_guide;
  if g.profile_id is not null and link.confirmed_at is null then
    raise exception 'This guide has not confirmed they work with you yet.';
  end if;
  if g.licence_status = 'rejected' then raise exception 'We could not confirm this guide''s licence.'; end if;

  select * into e from events where id = p_event for update;
  if not found or not can_see_event(e.host_id, e.id) then raise exception 'Trek not found'; end if;
  if g.profile_id = e.host_id then raise exception 'This guide is hosting the trek.'; end if;
  perform guide_slot_open(e);
  perform guide_not_member(p_event, p_guide);
  if exists (select 1 from guide_offers where event_id = p_event and guide_id = p_guide and status = 'open') then
    raise exception 'There is already an open offer for this guide on this trek.';
  end if;

  insert into guide_offers (event_id, guide_id, direction, rate_usd, created_by, company_id)
  values (p_event, p_guide, 'offer', p_rate, auth.uid(), p_company)
  returning id into new_id;
  perform notify(e.host_id, 'company', p_event,
    left((select name from companies where id = p_company) || ' offered ' || g.name || ' to guide ' || e.title, 200),
    'Open the trek to accept or decline.');
  return new_id;
end $$;

-- The assignment remembers the company whose offer the Host accepted. The offer is
-- marked accepted just before assign_guide() adds the assignment.
create function public.company_offer_accepted() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.company_id := (select o.company_id from guide_offers o
                     where o.event_id = new.event_id and o.guide_id = new.guide_id and o.status = 'accepted'
                     order by o.decided_at desc nulls last limit 1);
  return new;
end $$;

create trigger guide_assignments_company before insert on public.guide_assignments
  for each row execute function public.company_offer_accepted();

-- ---------------------------------------------------------------------------
-- company treks
-- ---------------------------------------------------------------------------

alter table public.events add column company_id uuid references public.companies (id) on delete set null;
create index events_company_idx on public.events (company_id) where company_id is not null;
grant select (company_id) on public.events to anon, authenticated;
grant insert (company_id) on public.events to authenticated;

-- A company trek's Host is a manager, or one of the company's confirmed Guides.
create function public.check_company_host() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.company_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.company_id is not distinct from old.company_id and new.host_id = old.host_id then
    return new;
  end if;
  if exists (select 1 from companies where id = new.company_id and removed_at is not null) then
    raise exception 'This company was removed by Synoh.';
  end if;
  if not exists (select 1 from company_managers where company_id = new.company_id and user_id = new.host_id)
     and not exists (select 1 from company_guides cg join guides g on g.id = cg.guide_id
                     where cg.company_id = new.company_id and g.profile_id = new.host_id and cg.confirmed_at is not null) then
    raise exception 'Only the company''s managers and guides can host its treks.';
  end if;
  return new;
end $$;

create trigger events_company_host before insert or update of company_id, host_id on public.events
  for each row execute function public.check_company_host();

-- ---------------------------------------------------------------------------
-- Porter Requests and Porter Offers
-- ---------------------------------------------------------------------------

create table public.porter_requests (
  id bigint generated always as identity primary key,
  event_id text not null references public.events (id) on delete cascade,
  porters int not null check (porters between 1 and 30),
  note text not null default '' check (char_length(note) <= 500),
  status text not null default 'open' check (status in ('open', 'filled', 'cancelled')),
  accepted_offer bigint,
  -- Filled by Staff when no company answered.
  staff_note text check (char_length(staff_note) <= 500),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index porter_requests_one_open on public.porter_requests (event_id) where status = 'open';

create table public.porter_offers (
  id bigint generated always as identity primary key,
  request_id bigint not null references public.porter_requests (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  porters int not null check (porters between 1 and 30),
  contact_name text not null check (char_length(btrim(contact_name)) between 2 and 80),
  contact_phone text not null check (char_length(btrim(contact_phone)) between 5 and 30),
  -- The price per Porter per day, in dollars, if the company gives one. Paid directly, never through Synoh.
  rate_usd int check (rate_usd between 0 and 1000),
  note text not null default '' check (char_length(note) <= 500),
  status text not null default 'open' check (status in ('open', 'accepted', 'declined', 'withdrawn', 'lapsed')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index porter_offers_one_open on public.porter_offers (request_id, company_id) where status = 'open';

alter table public.porter_requests enable row level security;
alter table public.porter_offers enable row level security;

create function public.request_host(p_request bigint) returns uuid
language sql stable security definer set search_path = public as $$
  select e.host_id from porter_requests r join events e on e.id = r.event_id where r.id = p_request;
$$;

-- The Host, Staff, and while it is open, any company's managers.
create policy "see porter requests" on public.porter_requests for select
  using (public.is_host(event_id) or public.is_staff() or (status = 'open' and public.manages_any_company()));
create policy "see porter offers" on public.porter_offers for select
  using (public.request_host(request_id) = auth.uid() or public.is_company_manager(company_id) or public.is_staff());

revoke all on public.porter_requests, public.porter_offers from anon, authenticated;
grant select on public.porter_requests, public.porter_offers to authenticated;

/** The Host asks for Porters. One open request per trek. */
create function public.request_porters(p_event text, p_porters int, p_note text) returns bigint
language plpgsql security definer set search_path = public set "TimeZone" to 'Asia/Kathmandu' as $$
declare
  e events%rowtype;
  new_id bigint;
begin
  select * into e from events where id = p_event for update;
  if not found or e.host_id <> auth.uid() then raise exception 'Only the host can ask for porters'; end if;
  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if e.start_date <= current_date then raise exception 'This trek has already started'; end if;
  if exists (select 1 from porter_requests where event_id = p_event and status = 'open') then
    raise exception 'You already asked for porters on this trek. Cancel that first to change it.';
  end if;
  insert into porter_requests (event_id, porters, note, created_by)
  values (p_event, p_porters, coalesce(btrim(p_note), ''), auth.uid())
  returning id into new_id;
  return new_id;
end $$;

create function public.cancel_porter_request(p_request bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if request_host(p_request) is distinct from auth.uid() then raise exception 'Only the host can do this'; end if;
  update porter_requests set status = 'cancelled', decided_at = now() where id = p_request and status = 'open';
  if not found then raise exception 'This request was already answered.'; end if;
  update porter_offers set status = 'lapsed', decided_at = now() where request_id = p_request and status = 'open';
end $$;

/** A company answers a Porter Request. */
create function public.company_offer_porters(p_company uuid, p_request bigint, p_porters int, p_contact_name text,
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

create function public.withdraw_porter_offer(p_offer bigint) returns void
language plpgsql security definer set search_path = public as $$
declare o porter_offers%rowtype;
begin
  select * into o from porter_offers where id = p_offer for update;
  if not found or not is_company_manager(o.company_id) then raise exception 'Offer not found'; end if;
  if o.status <> 'open' then raise exception 'This offer was already answered'; end if;
  update porter_offers set status = 'withdrawn', decided_at = now() where id = p_offer;
end $$;

/** The Host picks a company's Porter Offer, or turns one down. Picking one closes the request. */
create function public.respond_porter_offer(p_offer bigint, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  o porter_offers%rowtype;
  r porter_requests%rowtype;
  e events%rowtype;
begin
  select * into o from porter_offers where id = p_offer;
  if not found then raise exception 'Offer not found'; end if;
  select * into r from porter_requests where id = o.request_id for update;
  select * into e from events where id = r.event_id;
  if e.host_id <> auth.uid() then raise exception 'Only the host can answer this offer'; end if;
  select * into o from porter_offers where id = p_offer for update;
  if o.status <> 'open' or r.status <> 'open' then raise exception 'This offer was already answered'; end if;

  if p_accept is not true then
    update porter_offers set status = 'declined', decided_at = now() where id = p_offer;
    return;
  end if;
  update porter_offers set status = 'accepted', decided_at = now() where id = p_offer;
  update porter_offers set status = 'lapsed', decided_at = now() where request_id = r.id and status = 'open';
  update porter_requests set status = 'filled', accepted_offer = p_offer, decided_at = now() where id = r.id;
  perform notify(m.user_id, 'company', e.id, left('Your porters were picked for ' || e.title, 200),
                 'Call the host to settle the details. They pay the porters directly.')
  from company_managers m where m.company_id = o.company_id;
end $$;

/** Staff: a Porter Request no company answered in 48 hours, handled by phone. */
create function public.staff_fill_porter_request(p_request bigint, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare r porter_requests%rowtype;
begin
  perform require_staff();
  update porter_requests set status = 'filled', staff_note = left(btrim(coalesce(p_note, '')), 500), decided_at = now()
  where id = p_request and status = 'open'
  returning * into r;
  if not found then raise exception 'This request is no longer open.'; end if;
  update porter_offers set status = 'lapsed', decided_at = now() where request_id = p_request and status = 'open';
  perform notify(request_host(p_request), 'company', r.event_id, 'Porters arranged for your trek',
                 left(coalesce(nullif(r.staff_note, ''), 'The Synoh team found porters for you.'), 1000));
  perform log_staff('filled_porters', 'porter_request', p_request::text, p_note);
end $$;

-- ---------------------------------------------------------------------------
-- Staff and companies
-- ---------------------------------------------------------------------------

/** Staff give or take away a company's tick. */
create function public.staff_verify_company(p_company uuid, p_verified boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_staff();
  update companies set verified_at = case when p_verified then now() end, verified_by = case when p_verified then auth.uid() end
  where id = p_company;
  perform log_staff(case when p_verified then 'verified_company' else 'unverified_company' end, 'company', p_company::text, p_note);
end $$;

/** Staff remove a company, or bring it back. A removed company's page and offers disappear. */
create function public.staff_remove_company(p_company uuid, p_removed boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_staff();
  update companies set removed_at = case when p_removed then now() end where id = p_company;
  if p_removed then
    update guide_offers set status = 'withdrawn', decided_at = now() where company_id = p_company and status = 'open';
    update porter_offers set status = 'withdrawn', decided_at = now() where company_id = p_company and status = 'open';
  end if;
  perform log_staff(case when p_removed then 'removed_company' else 'restored_company' end, 'company', p_company::text, p_note);
end $$;

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind = any (array[
  'big_change', 'small_change', 'reconfirm', 'guide_reconfirm', 'guide_silent', 'guide_changed', 'removed', 'cancelled',
  'member_left', 'place_free', 'request_new', 'request_approved', 'request_declined', 'attendance_due', 'review_due',
  'review_received', 'strike', 'sanction', 'appeal_decided', 'sanction_lifted', 'medical_released', 'id_reviewed',
  'invited', 'followed_hosts', 'company']));

revoke execute on function public.require_manager(uuid), public.company_slug(text), public.check_company_host(),
  public.company_offer_accepted() from public, anon, authenticated;
grant execute on function public.is_company_manager(uuid), public.manages_any_company(), public.request_host(bigint)
  to anon, authenticated;
grant execute on function public.company_private(uuid), public.create_company(text, text, text, text, text),
  public.update_company(uuid, text, text, text, text, text), public.reset_manager_link(uuid), public.join_company(text),
  public.remove_manager(uuid, uuid), public.company_add_guide(uuid, text, text, text, text), public.confirm_company(uuid),
  public.end_company_guide(uuid, uuid), public.company_offer_guide(uuid, text, uuid, integer),
  public.request_porters(text, int, text), public.cancel_porter_request(bigint),
  public.company_offer_porters(uuid, bigint, int, text, text, int, text), public.withdraw_porter_offer(bigint),
  public.respond_porter_offer(bigint, boolean), public.staff_fill_porter_request(bigint, text),
  public.staff_verify_company(uuid, boolean, text), public.staff_remove_company(uuid, boolean, text)
  to authenticated;

-- A company's managers can withdraw the company's offer of a Guide, as the Guide can.
create or replace function public.withdraw_guide_offer(p_offer bigint) returns void
language plpgsql security definer set search_path = public as $$
declare
  o guide_offers%rowtype;
begin
  select * into o from guide_offers where id = p_offer for update;
  if not found then raise exception 'Offer not found'; end if;
  if not (
    (o.direction = 'invite' and is_host(o.event_id))
    or (o.direction = 'offer' and coalesce(o.guide_id = my_guide_id(), false))
    or (o.company_id is not null and is_company_manager(o.company_id))
  ) then
    raise exception 'Only the person who made this offer can withdraw it';
  end if;
  if o.status <> 'open' then raise exception 'This offer was already answered'; end if;
  update guide_offers set status = 'withdrawn', decided_at = now() where id = p_offer;
end $$;
