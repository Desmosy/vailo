-- Safety (slice 8): the Emergency Contact plan, check-ins with a status link,
-- Medical Info, and blocking in group chat and public questions.
--
-- Emergency Contact plan
--   * Sent at the 3-day reconfirm and after any big change, to the Emergency
--     Contact of everyone in the group (the host too).
--   * It has the route and dates, members' first names and countries, the
--     guide's name and licence number, and a check-in status link. Never phone
--     numbers.
--   * Email for now. Emails go into email_outbox and deliver_email_outbox()
--     hands them to the provider set in app_settings. With no provider set they
--     wait in the outbox. Locally seed.sql points it at Mailpit.
--
-- Check-ins
--   * Each person checks in for themselves ("I'm OK"). The host or guide can
--     check in the whole group, recorded as made by them.
--   * Every member gets an unguessable status link per trek. It shows their
--     latest check-in and who made it, and says plainly that days without
--     signal are normal. Anyone with the link can read it, signed in or not.
--
-- Medical Info
--   * Private by default. The host and guide can read it from 3 days before the
--     start until the end date. Members can hide it from the host, never from
--     the guide. Every read is logged.
--   * Outside that window only Staff can release it (slice 9 adds the screen).
--
-- Quiet leave was done in slice 6: only the host is told, never a reason.
--
-- Blocking now also hides messages in group chats and public questions, and
-- likes, both ways.

-- ---------------------------------------------------------------------------
-- settings (server only)
-- ---------------------------------------------------------------------------

create table public.app_settings (
  key text primary key,
  value text not null
);
alter table public.app_settings enable row level security;
-- No policies and no grants: only security definer functions read it.

create function public.setting(p_key text) returns text
language sql stable security definer set search_path = public as $$
  select value from app_settings where key = p_key;
$$;

-- Country names for the plan email. Same list as src/lib/countries.ts.
create table public.countries (
  code text primary key check (char_length(code) = 2),
  name text not null
);
insert into public.countries (code, name) values
  ('AF', 'Afghanistan'),
  ('AL', 'Albania'),
  ('DZ', 'Algeria'),
  ('AD', 'Andorra'),
  ('AO', 'Angola'),
  ('AG', 'Antigua & Barbuda'),
  ('AR', 'Argentina'),
  ('AM', 'Armenia'),
  ('AU', 'Australia'),
  ('AT', 'Austria'),
  ('AZ', 'Azerbaijan'),
  ('BS', 'Bahamas'),
  ('BH', 'Bahrain'),
  ('BD', 'Bangladesh'),
  ('BB', 'Barbados'),
  ('BY', 'Belarus'),
  ('BE', 'Belgium'),
  ('BZ', 'Belize'),
  ('BJ', 'Benin'),
  ('BT', 'Bhutan'),
  ('BO', 'Bolivia'),
  ('BA', 'Bosnia & Herzegovina'),
  ('BW', 'Botswana'),
  ('BR', 'Brazil'),
  ('BN', 'Brunei'),
  ('BG', 'Bulgaria'),
  ('BF', 'Burkina Faso'),
  ('BI', 'Burundi'),
  ('KH', 'Cambodia'),
  ('CM', 'Cameroon'),
  ('CA', 'Canada'),
  ('CV', 'Cape Verde'),
  ('CF', 'Central African Republic'),
  ('TD', 'Chad'),
  ('CL', 'Chile'),
  ('CN', 'China'),
  ('CO', 'Colombia'),
  ('KM', 'Comoros'),
  ('CG', 'Congo - Brazzaville'),
  ('CD', 'Congo - Kinshasa'),
  ('CR', 'Costa Rica'),
  ('CI', 'Côte d’Ivoire'),
  ('HR', 'Croatia'),
  ('CU', 'Cuba'),
  ('CY', 'Cyprus'),
  ('CZ', 'Czechia'),
  ('DK', 'Denmark'),
  ('DJ', 'Djibouti'),
  ('DM', 'Dominica'),
  ('DO', 'Dominican Republic'),
  ('EC', 'Ecuador'),
  ('EG', 'Egypt'),
  ('SV', 'El Salvador'),
  ('GQ', 'Equatorial Guinea'),
  ('ER', 'Eritrea'),
  ('EE', 'Estonia'),
  ('SZ', 'Eswatini'),
  ('ET', 'Ethiopia'),
  ('FJ', 'Fiji'),
  ('FI', 'Finland'),
  ('FR', 'France'),
  ('GA', 'Gabon'),
  ('GM', 'Gambia'),
  ('GE', 'Georgia'),
  ('DE', 'Germany'),
  ('GH', 'Ghana'),
  ('GR', 'Greece'),
  ('GD', 'Grenada'),
  ('GT', 'Guatemala'),
  ('GN', 'Guinea'),
  ('GW', 'Guinea-Bissau'),
  ('GY', 'Guyana'),
  ('HT', 'Haiti'),
  ('HN', 'Honduras'),
  ('HK', 'Hong Kong SAR China'),
  ('HU', 'Hungary'),
  ('IS', 'Iceland'),
  ('IN', 'India'),
  ('ID', 'Indonesia'),
  ('IR', 'Iran'),
  ('IQ', 'Iraq'),
  ('IE', 'Ireland'),
  ('IL', 'Israel'),
  ('IT', 'Italy'),
  ('JM', 'Jamaica'),
  ('JP', 'Japan'),
  ('JO', 'Jordan'),
  ('KZ', 'Kazakhstan'),
  ('KE', 'Kenya'),
  ('KI', 'Kiribati'),
  ('KW', 'Kuwait'),
  ('KG', 'Kyrgyzstan'),
  ('LA', 'Laos'),
  ('LV', 'Latvia'),
  ('LB', 'Lebanon'),
  ('LS', 'Lesotho'),
  ('LR', 'Liberia'),
  ('LY', 'Libya'),
  ('LI', 'Liechtenstein'),
  ('LT', 'Lithuania'),
  ('LU', 'Luxembourg'),
  ('MO', 'Macao SAR China'),
  ('MG', 'Madagascar'),
  ('MW', 'Malawi'),
  ('MY', 'Malaysia'),
  ('MV', 'Maldives'),
  ('ML', 'Mali'),
  ('MT', 'Malta'),
  ('MH', 'Marshall Islands'),
  ('MR', 'Mauritania'),
  ('MU', 'Mauritius'),
  ('MX', 'Mexico'),
  ('FM', 'Micronesia'),
  ('MD', 'Moldova'),
  ('MC', 'Monaco'),
  ('MN', 'Mongolia'),
  ('ME', 'Montenegro'),
  ('MA', 'Morocco'),
  ('MZ', 'Mozambique'),
  ('MM', 'Myanmar (Burma)'),
  ('NA', 'Namibia'),
  ('NR', 'Nauru'),
  ('NP', 'Nepal'),
  ('NL', 'Netherlands'),
  ('NZ', 'New Zealand'),
  ('NI', 'Nicaragua'),
  ('NE', 'Niger'),
  ('NG', 'Nigeria'),
  ('KP', 'North Korea'),
  ('MK', 'North Macedonia'),
  ('NO', 'Norway'),
  ('OM', 'Oman'),
  ('PK', 'Pakistan'),
  ('PW', 'Palau'),
  ('PS', 'Palestinian Territories'),
  ('PA', 'Panama'),
  ('PG', 'Papua New Guinea'),
  ('PY', 'Paraguay'),
  ('PE', 'Peru'),
  ('PH', 'Philippines'),
  ('PL', 'Poland'),
  ('PT', 'Portugal'),
  ('PR', 'Puerto Rico'),
  ('QA', 'Qatar'),
  ('RO', 'Romania'),
  ('RU', 'Russia'),
  ('RW', 'Rwanda'),
  ('WS', 'Samoa'),
  ('SM', 'San Marino'),
  ('ST', 'São Tomé & Príncipe'),
  ('SA', 'Saudi Arabia'),
  ('SN', 'Senegal'),
  ('RS', 'Serbia'),
  ('SC', 'Seychelles'),
  ('SL', 'Sierra Leone'),
  ('SG', 'Singapore'),
  ('SK', 'Slovakia'),
  ('SI', 'Slovenia'),
  ('SB', 'Solomon Islands'),
  ('SO', 'Somalia'),
  ('ZA', 'South Africa'),
  ('KR', 'South Korea'),
  ('SS', 'South Sudan'),
  ('ES', 'Spain'),
  ('LK', 'Sri Lanka'),
  ('KN', 'St. Kitts & Nevis'),
  ('LC', 'St. Lucia'),
  ('VC', 'St. Vincent & Grenadines'),
  ('SD', 'Sudan'),
  ('SR', 'Suriname'),
  ('SE', 'Sweden'),
  ('CH', 'Switzerland'),
  ('SY', 'Syria'),
  ('TW', 'Taiwan'),
  ('TJ', 'Tajikistan'),
  ('TZ', 'Tanzania'),
  ('TH', 'Thailand'),
  ('TL', 'Timor-Leste'),
  ('TG', 'Togo'),
  ('TO', 'Tonga'),
  ('TT', 'Trinidad & Tobago'),
  ('TN', 'Tunisia'),
  ('TR', 'Türkiye'),
  ('TM', 'Turkmenistan'),
  ('TV', 'Tuvalu'),
  ('UG', 'Uganda'),
  ('UA', 'Ukraine'),
  ('AE', 'United Arab Emirates'),
  ('GB', 'United Kingdom'),
  ('US', 'United States'),
  ('UY', 'Uruguay'),
  ('UZ', 'Uzbekistan'),
  ('VU', 'Vanuatu'),
  ('VA', 'Vatican City'),
  ('VE', 'Venezuela'),
  ('VN', 'Vietnam'),
  ('YE', 'Yemen'),
  ('ZM', 'Zambia'),
  ('ZW', 'Zimbabwe');
alter table public.countries enable row level security;
create policy "countries are public" on public.countries for select using (true);
grant select on public.countries to anon, authenticated;

-- ---------------------------------------------------------------------------
-- email outbox
-- ---------------------------------------------------------------------------

create table public.email_outbox (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('plan')),
  to_email text not null check (char_length(to_email) between 3 and 120),
  to_name text not null default '',
  subject text not null check (char_length(subject) <= 200),
  body text not null check (char_length(body) <= 8000),
  event_id text references public.events (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  request_id bigint
);
create index email_outbox_queued_idx on public.email_outbox (created_at) where sent_at is null;
alter table public.email_outbox enable row level security;
-- Nobody reads it through the API, it holds other people's contact emails.

create extension if not exists pg_net;

-- Hand queued emails to the provider. Only 'mailpit' (local) so far; a real
-- provider is a new branch here plus its settings.
create function public.deliver_email_outbox() returns void
language plpgsql security definer set search_path = public as $$
declare
  provider text := setting('email_provider');
  url text := setting('email_send_url');
  sender text := coalesce(setting('email_from'), 'safety@vailo.app');
  m email_outbox%rowtype;
  req bigint;
begin
  if provider is null or url is null then return; end if;
  for m in select * from email_outbox where sent_at is null order by created_at limit 50 for update skip locked loop
    if provider = 'mailpit' then
      select net.http_post(
        url := url,
        body := jsonb_build_object(
          'From', jsonb_build_object('Email', sender, 'Name', 'Vailo safety'),
          'To', jsonb_build_array(jsonb_build_object('Email', m.to_email, 'Name', m.to_name)),
          'Subject', m.subject,
          'Text', m.body
        ),
        headers := '{"Content-Type": "application/json"}'::jsonb
      ) into req;
    else
      continue;
    end if;
    update email_outbox set sent_at = now(), request_id = req where id = m.id;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- status links and check-ins
-- ---------------------------------------------------------------------------

create table public.status_links (
  token text primary key default encode(extensions.gen_random_bytes(18), 'hex'),
  event_id text not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);
alter table public.status_links enable row level security;
create policy "see own status link" on public.status_links for select using (user_id = auth.uid());
grant select on public.status_links to authenticated;

create function public.status_token(p_event text, p_user uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  tok text;
begin
  select token into tok from status_links where event_id = p_event and user_id = p_user;
  if found then return tok; end if;
  insert into status_links (event_id, user_id) values (p_event, p_user)
  on conflict (event_id, user_id) do nothing
  returning token into tok;
  if tok is null then
    select token into tok from status_links where event_id = p_event and user_id = p_user;
  end if;
  return tok;
end $$;

create table public.check_ins (
  id bigint generated always as identity primary key,
  event_id text not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Who pressed the button: the person themselves, or the host or guide for the group.
  by_user uuid references public.profiles (id) on delete set null,
  by_role text not null check (by_role in ('self', 'host', 'guide')),
  note text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);
create index check_ins_event_idx on public.check_ins (event_id, user_id, created_at desc);
alter table public.check_ins enable row level security;
-- The group sees each other's check-ins.
create policy "group sees check-ins" on public.check_ins for select
  using (public.is_going(event_id) or public.is_event_guide(event_id) or public.is_host(event_id));
grant select on public.check_ins to authenticated;

-- Check-ins are open from the day before the start to the day after the end.
create function public.check_in_window(e events) returns void
language plpgsql stable as $$
begin
  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if current_date < e.start_date - 1 or current_date > e.end_date + 1 then
    raise exception 'Check-ins open the day before the trek and close the day after it ends.';
  end if;
end $$;

-- The signed-in person: 'host', 'guide', 'member' or null.
create function public.role_on(p_event text) returns text
language sql stable security definer set search_path = public as $$
  select case
    when is_host(p_event) then 'host'
    when exists (select 1 from guide_assignments a join guides g on g.id = a.guide_id
                 where a.event_id = p_event and g.profile_id = auth.uid()) then 'guide'
    when is_going(p_event) then 'member'
  end;
$$;

create function public.check_in(p_event text, p_note text default '') returns void
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  role text := role_on(p_event);
begin
  perform check_standing('post');
  select * into e from events where id = p_event;
  if not found then raise exception 'Trek not found'; end if;
  if role is null then raise exception 'Only people on this trek can check in.'; end if;
  perform check_in_window(e);
  insert into check_ins (event_id, user_id, by_user, by_role, note)
  values (p_event, auth.uid(), auth.uid(), 'self', left(btrim(coalesce(p_note, '')), 200));
end $$;

-- The host or guide checks in everyone in the group, themselves included.
create function public.check_in_group(p_event text, p_note text default '') returns int
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  role text := role_on(p_event);
  n int;
begin
  perform check_standing('post');
  select * into e from events where id = p_event;
  if not found then raise exception 'Trek not found'; end if;
  if role not in ('host', 'guide') then raise exception 'Only the host or the guide can check in the group.'; end if;
  perform check_in_window(e);
  insert into check_ins (event_id, user_id, by_user, by_role, note)
  select p_event, m.user_id, auth.uid(), case when m.user_id = auth.uid() then 'self' else role end,
         left(btrim(coalesce(p_note, '')), 200)
  from memberships m where m.event_id = p_event and m.status = 'going'
  union all
  select p_event, auth.uid(), auth.uid(), 'self', left(btrim(coalesce(p_note, '')), 200)
  where role = 'guide' and not is_going(p_event);
  get diagnostics n = row_count;
  return n;
end $$;

-- The signed-in member's own status link for a trek, to pass on to anyone.
create function public.my_status_token(p_event text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if role_on(p_event) is null then raise exception 'Only people on this trek have a status link.'; end if;
  return status_token(p_event, auth.uid());
end $$;

-- What an Emergency Contact sees on the status link. No sign-in needed.
create function public.status_by_token(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'first_name', first_name(l.user_id),
    'title', e.title,
    'start_date', e.start_date,
    'end_date', e.end_date,
    'start_point', e.start_point,
    'region', e.region,
    'status', e.status,
    'check_ins', coalesce((
      select jsonb_agg(jsonb_build_object(
        'at', c.created_at,
        'by_role', c.by_role,
        'by_name', case when c.by_role = 'self' then null else first_name(c.by_user) end,
        'note', c.note
      ) order by c.created_at desc)
      from (select * from check_ins where event_id = l.event_id and user_id = l.user_id order by created_at desc limit 10) c
    ), '[]'::jsonb)
  )
  from status_links l join events e on e.id = l.event_id
  where l.token = p_token;
$$;

-- ---------------------------------------------------------------------------
-- the Emergency Contact plan
-- ---------------------------------------------------------------------------

alter table public.events add column plan_sent_at timestamptz;

create function public.plan_email_body(p_event text, p_user uuid, p_contact text) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  e events%rowtype;
  who text := first_name(p_user);
  group_line text;
  guide_line text;
  link text;
begin
  select * into e from events where id = p_event;
  select string_agg(first_name(m.user_id) || coalesce(' (' || c.name || ')', ''), ', ' order by m.created_at)
  into group_line
  from memberships m join profiles p on p.id = m.user_id left join countries c on c.code = p.country
  where m.event_id = p_event and m.status = 'going';

  select g.name || ', licence ' || g.licence_number
         || case when g.licence_status = 'verified' and g.suspended_at is null then ' (checked by Vailo)' else ' (not yet checked by Vailo)' end
  into guide_line
  from guide_assignments a join guides g on g.id = a.guide_id where a.event_id = p_event;

  link := coalesce(setting('app_url'), 'https://vailo.app') || '/status/' || status_token(p_event, p_user);

  return 'Hi ' || coalesce(nullif(split_part(btrim(p_contact), ' ', 1), ''), 'there') || E',\n\n'
    || who || E' named you as their emergency contact on Vailo. This is the plan for their trek.\n\n'
    || 'Trek: ' || e.title || E'\n'
    || 'Where: ' || initcap(e.region) || ', starting at ' || e.start_point || E'\n'
    || 'Dates: ' || day_range(e.start_date, e.end_date) || ' ' || to_char(e.end_date, 'YYYY') || E'\n'
    || 'Group: ' || coalesce(group_line, who) || E'\n'
    || 'Guide: ' || coalesce(guide_line, 'no licensed guide on this trek') || E'\n\n'
    || 'Check-ins: ' || link || E'\n'
    || who || ' checks in on Vailo whenever there is signal. Days without signal are normal on the trail, '
    || E'so a quiet day or two is not by itself a reason to worry.\n\n'
    || E'If the plan changes, we send you the new one. If you are worried and can''t reach them, reply to this email.\n\n'
    || 'Vailo';
end $$;

-- Queue the plan for every Emergency Contact with an email in the group.
create function public.queue_plan(p_event text, p_why text) returns int
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  n int;
begin
  select * into e from events where id = p_event;
  insert into email_outbox (kind, to_email, to_name, subject, body, event_id, user_id)
  select 'plan', btrim(pp.emergency_email), pp.emergency_name,
         left(first_name(m.user_id) || '''s trek plan' || case when p_why = 'changed' then ' has changed' else '' end || ': ' || e.title, 200),
         plan_email_body(p_event, m.user_id, pp.emergency_name),
         p_event, m.user_id
  from memberships m join profile_private pp on pp.id = m.user_id
  where m.event_id = p_event and m.status = 'going' and btrim(pp.emergency_email) like '%@%';
  get diagnostics n = row_count;
  update events set plan_sent_at = now() where id = p_event;
  return n;
end $$;

-- Plans due: the 3-day prompt went out, or a big change happened, since the
-- last plan. Runs every minute with the outbox.
create function public.queue_due_plans() returns void
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
begin
  for e in
    select * from events
    where status = 'open' and end_date >= current_date
      and (
        (start_prompt_at is not null and (plan_sent_at is null or plan_sent_at < start_prompt_at))
        or (big_change_at is not null and (plan_sent_at is null or plan_sent_at < big_change_at))
      )
    for update skip locked
  loop
    perform queue_plan(e.id, case when e.plan_sent_at < e.big_change_at then 'changed' else 'start' end);
  end loop;
end $$;

select cron.schedule('vailo-safety-mail', '* * * * *', 'select public.queue_due_plans(); select public.deliver_email_outbox();');

-- ---------------------------------------------------------------------------
-- Medical Info
-- ---------------------------------------------------------------------------

create table public.medical_info (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  notes text not null default '' check (char_length(notes) <= 2000),
  -- The guide always sees it in the window; the host only if this is false.
  hide_from_host boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.medical_info enable row level security;
create policy "own medical info" on public.medical_info for select using (user_id = auth.uid());
create policy "add own medical info" on public.medical_info for insert with check (user_id = auth.uid());
create policy "edit own medical info" on public.medical_info for update using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on public.medical_info to authenticated;

-- Every time someone other than the person reads it.
create table public.medical_access_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  event_id text references public.events (id) on delete set null,
  read_by uuid references public.profiles (id) on delete set null,
  read_as text not null check (read_as in ('host', 'guide', 'staff')),
  -- For Staff releases: who asked (an Emergency Contact, a rescue service).
  requested_by text,
  note text not null default '' check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);
alter table public.medical_access_log enable row level security;
-- People can see who read theirs.
create policy "see reads of own info" on public.medical_access_log for select using (user_id = auth.uid() or public.is_staff());
grant select on public.medical_access_log to authenticated;

-- The group's Medical Info for the host or guide, from 3 days before the start
-- until the end date. Each read is logged.
create function public.group_medical_info(p_event text)
returns table (user_id uuid, name text, notes text, updated_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  role text := role_on(p_event);
begin
  select * into e from events where id = p_event;
  if not found then raise exception 'Trek not found'; end if;
  if role is distinct from 'host' and role is distinct from 'guide' then
    raise exception 'Only the host and the guide can see medical info.';
  end if;
  if role = 'guide' and not is_event_guide(p_event) then
    raise exception 'Medical info opens once your guide licence is checked.';
  end if;
  if e.status <> 'open' or current_date < e.start_date - 3 or current_date > e.end_date then
    raise exception 'Medical info is only shared from 3 days before the start until the end date.';
  end if;

  insert into medical_access_log (user_id, event_id, read_by, read_as)
  select mi.user_id, p_event, auth.uid(), role
  from memberships m join medical_info mi on mi.user_id = m.user_id
  where m.event_id = p_event and m.status = 'going' and m.user_id <> auth.uid()
    and btrim(mi.notes) <> '' and (role = 'guide' or not mi.hide_from_host);

  return query
    select m.user_id, p.name, mi.notes, mi.updated_at
    from memberships m
    join profiles p on p.id = m.user_id
    join medical_info mi on mi.user_id = m.user_id
    where m.event_id = p_event and m.status = 'going' and m.user_id <> auth.uid()
      and btrim(mi.notes) <> '' and (role = 'guide' or not mi.hide_from_host)
    order by p.name;
end $$;

-- ---------------------------------------------------------------------------
-- blocking in group chat, public questions and like counts
-- ---------------------------------------------------------------------------

drop policy "read messages" on public.messages;
create policy "read messages" on public.messages for select
  using (
    (channel = 'public' or public.is_going(event_id) or public.is_event_guide(event_id))
    and (user_id = auth.uid() or not public.blocked_with(user_id))
  );

drop policy "members read likes" on public.post_likes;
create policy "members read likes" on public.post_likes for select to authenticated
  using (user_id = auth.uid() or not public.blocked_with(user_id));

-- ---------------------------------------------------------------------------
-- grants
-- ---------------------------------------------------------------------------

revoke execute on function public.setting(text) from anon, authenticated, public;
revoke execute on function public.deliver_email_outbox() from anon, authenticated, public;
revoke execute on function public.status_token(text, uuid) from anon, authenticated, public;
revoke execute on function public.plan_email_body(text, uuid, text) from anon, authenticated, public;
revoke execute on function public.queue_plan(text, text) from anon, authenticated, public;
revoke execute on function public.queue_due_plans() from anon, authenticated, public;
revoke execute on function public.check_in(text, text) from anon, public;
revoke execute on function public.check_in_group(text, text) from anon, public;
revoke execute on function public.group_medical_info(text) from anon, public;
revoke execute on function public.role_on(text) from anon, public;

revoke execute on function public.my_status_token(text) from anon, public;
grant execute on function public.my_status_token(text) to authenticated;
grant execute on function public.check_in(text, text) to authenticated;
grant execute on function public.check_in_group(text, text) to authenticated;
grant execute on function public.group_medical_info(text) to authenticated;
grant execute on function public.role_on(text) to authenticated;
grant execute on function public.status_by_token(text) to anon, authenticated;

alter publication supabase_realtime add table public.check_ins;
