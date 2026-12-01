-- Slice 11, polish step 4: Teahouses and Stops in the database, and Checked
-- Route Packs (ADR 0003).
--
-- A Route Pack is now a file (trail, heights, days, warnings, permits) plus
-- these rows. The `route-pack` function merges them when it serves a pack.
-- Staff keep the Teahouses up to date after each phone call. Only Staff can
-- read or change these tables directly; groups get them through the pack.

create table public.route_stops (
  route_key text not null check (route_key ~ '^[a-z0-9-]{2,40}$'),
  id text not null check (id ~ '^[a-z0-9-]{2,60}$'),
  name text not null check (char_length(name) between 2 and 80),
  lng double precision not null,
  lat double precision not null,
  ele integer,
  -- Kilometres along the Route's trail from its start.
  km numeric(6, 2) not null,
  -- The OpenStreetMap object it came from, so a later import matches it.
  osm text,
  primary key (route_key, id)
);

create table public.teahouses (
  -- OpenStreetMap-based ids look like 'n1382858894'; ones Staff add get 't-' and a random part.
  id text primary key default ('t-' || substr(md5(random()::text), 1, 10)),
  route_key text not null,
  stop_id text not null,
  name text not null check (char_length(name) between 2 and 100),
  -- Null until someone puts it on the map: the Staff editor lists these.
  lng double precision,
  lat double precision,
  km numeric(6, 2),
  phone text check (phone is null or char_length(phone) <= 80),
  osm text,
  note text check (note is null or char_length(note) <= 300),
  -- What Staff last heard on the phone. No prices: they change too often to promise.
  season text not null default 'unknown' check (season in ('open', 'closed', 'unknown')),
  shower boolean,
  charging boolean,
  wifi boolean,
  beds integer check (beds is null or beds between 0 and 500),
  confirmed_at date,
  confirmed_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  foreign key (route_key, stop_id) references public.route_stops (route_key, id) on update cascade,
  check ((lng is null) = (lat is null) and (lng is null) = (km is null))
);
create index teahouses_route_idx on public.teahouses (route_key, stop_id);

-- A Route Pack is Checked once a licensed Guide who works the Route has
-- reviewed it and Staff have rung its Teahouses.
create table public.route_pack_checks (
  route_key text primary key,
  checked_at date not null,
  guide_id uuid not null references public.guides (id),
  -- The Guide is named on the pack only if they agreed to it.
  guide_credited boolean not null default false,
  checked_by uuid references public.profiles (id) on delete set null
);

alter table public.route_stops enable row level security;
alter table public.teahouses enable row level security;
alter table public.route_pack_checks enable row level security;

create policy "staff read stops" on public.route_stops for select using (public.is_staff());
create policy "staff read teahouses" on public.teahouses for select using (public.is_staff());
create policy "staff add teahouses" on public.teahouses for insert with check (public.is_staff());
create policy "staff change teahouses" on public.teahouses for update using (public.is_staff()) with check (public.is_staff());
create policy "staff read checks" on public.route_pack_checks for select using (public.is_staff());
grant select on public.route_stops, public.route_pack_checks to authenticated;
grant select, insert, update on public.teahouses to authenticated;

-- Who changed a Teahouse and when, and a line in the Staff log.
create function public.teahouse_touched() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  if tg_op = 'UPDATE' and new.confirmed_at is distinct from old.confirmed_at and new.confirmed_at is not null then
    new.confirmed_by := auth.uid();
  end if;
  if auth.uid() is not null then
    insert into staff_actions (staff_id, action, target_type, target_id, note)
    values (auth.uid(), case when tg_op = 'INSERT' then 'teahouse_added' else 'teahouse_updated' end, 'teahouse', new.id, new.name);
  end if;
  return new;
end $$;

create trigger teahouses_touched before insert or update on public.teahouses
  for each row execute function public.teahouse_touched();

-- Staff mark a pack Checked. Every Teahouse not closed for the season must
-- have been confirmed by phone in the last 90 days, and the Guide's licence
-- must be verified.
create function public.mark_route_pack_checked(p_route text, p_guide uuid, p_credited boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  stale int;
begin
  if not is_staff() then raise exception 'Only staff can do this'; end if;
  if not exists (select 1 from guides where id = p_guide and licence_status = 'verified') then
    raise exception 'The reviewing guide needs a verified licence.';
  end if;
  select count(*) into stale from teahouses
  where route_key = p_route and season <> 'closed'
    and (confirmed_at is null or confirmed_at < current_date - 90);
  if stale > 0 then
    raise exception '% teahouses have not been confirmed by phone in the last 90 days.', stale;
  end if;
  insert into route_pack_checks (route_key, checked_at, guide_id, guide_credited, checked_by)
  values (p_route, current_date, p_guide, coalesce(p_credited, false), auth.uid())
  on conflict (route_key) do update set checked_at = excluded.checked_at, guide_id = excluded.guide_id,
    guide_credited = excluded.guide_credited, checked_by = excluded.checked_by;
  insert into staff_actions (staff_id, action, target_type, target_id, note)
  values (auth.uid(), 'route_pack_checked', 'route', p_route, (select name from guides where id = p_guide));
end $$;

create function public.unmark_route_pack_checked(p_route text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Only staff can do this'; end if;
  delete from route_pack_checks where route_key = p_route;
  insert into staff_actions (staff_id, action, target_type, target_id, note)
  values (auth.uid(), 'route_pack_unchecked', 'route', p_route, '');
end $$;

revoke execute on function public.mark_route_pack_checked(text, uuid, boolean) from public, anon;
revoke execute on function public.unmark_route_pack_checked(text) from public, anon;
grant execute on function public.mark_route_pack_checked(text, uuid, boolean) to authenticated;
grant execute on function public.unmark_route_pack_checked(text) to authenticated;
revoke execute on function public.teahouse_touched() from public, anon, authenticated;

-- Annapurna Base Camp, from the first draft's file (OpenStreetMap, 1 Dec 2026).
-- The import runs without a signed-in person, so nothing is logged for it.
insert into public.route_stops (route_key, id, name, lng, lat, ele, km, osm) values
  ('abc', 'jhinu', 'Jhinu Danda', 83.8241, 28.4096, 1780, 0.7, null),
  ('abc', 'chhomrong', 'Chhomrong', 83.8183, 28.4185, 2170, 2.7, null),
  ('abc', 'sinuwa', 'Sinuwa', 83.8385, 28.4353, 2340, 6.6, null),
  ('abc', 'bamboo', 'Bamboo', 83.8569, 28.457, 2310, 10.1, null),
  ('abc', 'dovan', 'Dovan', 83.8699, 28.4699, 2505, 12.3, null),
  ('abc', 'himalaya', 'Himalaya', 83.8887, 28.4848, 2920, 15.4, null),
  ('abc', 'deurali', 'Deurali', 83.8983, 28.4976, 3200, 17.5, null),
  ('abc', 'mbc', 'Machapuchare Base Camp', 83.9075, 28.5265, 3700, 21.1, null),
  ('abc', 'abc', 'Annapurna Base Camp', 83.878, 28.5307, 4130, 24.1, null);

insert into public.teahouses (id, route_key, stop_id, name, lng, lat, km, phone, osm) values
  ('n1382858894', 'abc', 'jhinu', 'Nice View Lodge', 83.81915, 28.41229, 1.7, '9846857496,9816158865', 'node/1382858894'),
  ('n1382924926', 'abc', 'sinuwa', 'Hotel Himal', 83.82941, 28.4281, 5.1, null, 'node/1382924926'),
  ('n1382933234', 'abc', 'deurali', 'Shangrila Guest House and Restaurant', 83.89829, 28.49746, 17.4, '9746041597,9746050440', 'node/1382933234'),
  ('n1382946119', 'abc', 'mbc', 'Gurung Co-Operative Guest House and Restaurant', 83.90765, 28.52654, 21.1, '9746088886', 'node/1382946119'),
  ('n1382948717', 'abc', 'abc', 'Hotel Paradise Garden and Restaurant', 83.87806, 28.53087, 24.1, null, 'node/1382948717'),
  ('n1736453202', 'abc', 'deurali', 'New Panorama', 83.89787, 28.49727, 17.4, '9746028014', 'node/1736453202'),
  ('n1736457253', 'abc', 'himalaya', 'Himalaya Guesthouse', 83.88878, 28.4846, 15.4, '9746069234', 'node/1736457253'),
  ('n1736458295', 'abc', 'jhinu', 'Hotel Namaste and Restaurant', 83.82438, 28.40904, 0.6, '977 9856068888,9846267024', 'node/1736458295'),
  ('n1736662522', 'abc', 'sinuwa', 'Hill Top Lodge', 83.83849, 28.43465, 6.5, '9847023138', 'node/1736662522'),
  ('n1736669828', 'abc', 'sinuwa', 'Sinuwa Guesthouse', 83.83846, 28.43565, 6.6, null, 'node/1736669828'),
  ('n1736683294', 'abc', 'chhomrong', 'Green View', 83.82607, 28.42835, 4.7, null, 'node/1736683294'),
  ('n4165957007', 'abc', 'mbc', 'Fishtail Guesthouse', 83.90736, 28.52697, 21.1, '9746089377,9846037924,9846343315,97460354615', 'node/4165957007'),
  ('n4165958406', 'abc', 'abc', 'Annapurna Guest House & Restaurant', 83.87838, 28.5307, 24.0, '9746012266,994610001', 'node/4165958406'),
  ('n4193320690', 'abc', 'mbc', 'Machhapuchhare Guest House and Restaurant', 83.90775, 28.52632, 21.0, '+977 9746088885,9746041616, +977 9746134350', 'node/4193320690'),
  ('n4193344089', 'abc', 'deurali', 'Dream Lodge', 83.89805, 28.49734, 17.4, null, 'node/4193344089'),
  ('n4193344090', 'abc', 'mbc', 'Shankar Guest House and Restaurant', 83.90753, 28.52673, 21.1, '9746064813,9846293225,061696484', 'node/4193344090'),
  ('n4193344289', 'abc', 'deurali', 'Deurali Guest House', 83.89917, 28.4983, 17.6, null, 'node/4193344289'),
  ('n4193344390', 'abc', 'abc', 'Snowland Lodge And Restaurant', 83.87804, 28.53063, 24.1, '+977 61696834, +977 9746090180', 'node/4193344390'),
  ('n4193344490', 'abc', 'abc', 'Annapurna Sanctuary Lodge & Restaurant', 83.87827, 28.53046, 24.0, '994610000,061696988', 'node/4193344490'),
  ('n4701616590', 'abc', 'bamboo', 'The Bamboo Guest House', 83.85665, 28.45691, 10.0, '9816159216', 'node/4701616590'),
  ('n4701701989', 'abc', 'sinuwa', 'Sinuwa Inn', 83.83005, 28.42797, 5.2, null, 'node/4701701989'),
  ('n4711666110', 'abc', 'bamboo', 'Trekking Guest House', 83.8566, 28.45688, 10.0, null, 'node/4711666110'),
  ('n4711669501', 'abc', 'mbc', 'Ganga Purna View Lodge', 83.90857, 28.52384, 20.8, '9746041579', 'node/4711669501'),
  ('n5141185722', 'abc', 'chhomrong', 'Real chhomrong lodge and restaurant', 83.81685, 28.41712, 2.5, '9846359659', 'node/5141185722'),
  ('n5634143221', 'abc', 'dovan', 'Destination ABC', 83.87461, 28.47343, 13.0, '9746133825,9746133821,9746133839', 'node/5634143221'),
  ('n6965613117', 'abc', 'sinuwa', 'Sinuwa lodge and Restaurant', 83.83838, 28.43488, 6.5, null, 'node/6965613117'),
  ('n6965620686', 'abc', 'chhomrong', 'Century Sweet Home', 83.81902, 28.42582, 3.7, '+977 9846651721', 'node/6965620686'),
  ('n6965630892', 'abc', 'sinuwa', 'Preeti Guest House and Restaurant', 83.83008, 28.42805, 5.2, '+977 9846342258', 'node/6965630892'),
  ('n6968249336', 'abc', 'chhomrong', 'Garden Villa Lodge and Restaurant', 83.81743, 28.42253, 3.2, null, 'node/6968249336'),
  ('n6978891169', 'abc', 'jhinu', 'Tibet Guest House & Restaurant', 83.82389, 28.40945, 0.7, '9746015418, 9846318961, 9845306024', 'node/6978891169'),
  ('n6978891170', 'abc', 'jhinu', 'Hotel Ever Green and Restaurant', 83.82395, 28.40986, 0.8, '9746007049, 9746019250, 9856031459, 9846148858', 'node/6978891170'),
  ('n6978891253', 'abc', 'jhinu', 'Jhinu Guest House', 83.82375, 28.40977, 0.8, '9741030296, 9846211474, 9746041598', 'node/6978891253'),
  ('n6978891254', 'abc', 'jhinu', 'Hot Spring Cottage', 83.82411, 28.41007, 0.8, '9846394428, 9846223126,9856036459,9827192400', 'node/6978891254'),
  ('n11372834470', 'abc', 'sinuwa', 'Namaste Buddha Lodge', 83.83046, 28.42878, 5.3, null, 'node/11372834470'),
  ('n11729745069', 'abc', 'abc', 'Sunrise Guesthouse & restaurant', 83.87717, 28.53088, 24.11, '+977 9866099316', 'node/11729745069'),
  ('n12254467701', 'abc', 'bamboo', 'Bambou Guest House & Restaurant', 83.85669, 28.45682, 10.0, null, 'node/12254467701'),
  ('n12254467801', 'abc', 'himalaya', 'Himalaya Hotel & Restaurant', 83.88867, 28.48473, 15.4, null, 'node/12254467801'),
  ('n12862589839', 'abc', 'chhomrong', 'Hotel Alpine', 83.81736, 28.41701, 2.5, null, 'node/12862589839'),
  ('n13700242706', 'abc', 'dovan', 'Greenland guest house and restaurant', 83.87483, 28.47346, 13.0, null, 'node/13700242706'),
  ('n14424514990', 'abc', 'abc', 'Hotel Peaceful & Restaurant', 83.87739, 28.53054, 24.11, '+977 9864381912', 'node/14424514990'),
  ('w219995193', 'abc', 'chhomrong', 'Chomrong Cottage', 83.81752, 28.41964, 2.8, '+977 9756000211, +977 9746065895', 'way/219995193'),
  ('w219995194', 'abc', 'chhomrong', 'Chomrong Mountain View Lodge and Restaurant', 83.81827, 28.41867, 2.7, '9846304412, 9746032972, 9746050986', 'way/219995194'),
  ('w219995195', 'abc', 'chhomrong', 'Elysium Guest House', 83.81787, 28.41945, 2.8, '9746064598, 9746065630, 9746065748', 'way/219995195'),
  ('w219995198', 'abc', 'chhomrong', 'Excellent View Top Lodge and Restaurant', 83.8185, 28.41783, 2.6, '9746007959, 9756000261, 9856020909', 'way/219995198'),
  ('w219995199', 'abc', 'chhomrong', 'Fishtail Guest House and Restaurant', 83.81902, 28.41562, 2.3, '9746041774, 9846209044', 'way/219995199'),
  ('w219995204', 'abc', 'chhomrong', 'Heaven View Guest House and Restaurant', 83.81844, 28.41428, 2.1, '9746015584, 9846449051', 'way/219995204'),
  ('w219995207', 'abc', 'chhomrong', 'Himalaya View Guest House and Restaurant', 83.81883, 28.41596, 2.3, '9756000406, 9746064813, 9846342678', 'way/219995207'),
  ('w219995230', 'abc', 'chhomrong', 'International Guest-House and Restaurant', 83.81808, 28.41816, 2.7, '9746014896, 9846107026', 'way/219995230'),
  ('w219995232', 'abc', 'chhomrong', 'Kalpana Guest-House and Restaurant', 83.81869, 28.41813, 2.6, '9746086194, 9746007618, 9746028552, 9814148554', 'way/219995232'),
  ('w219995240', 'abc', 'chhomrong', 'Lucky Guest House and Restaurant', 83.81774, 28.41904, 2.8, '9746068008, 9846054685', 'way/219995240'),
  ('w219995246', 'abc', 'chhomrong', 'Monalisha Lodge (Moonlight)', 83.81761, 28.41936, 2.8, '9746030815, 9746023555', 'way/219995246'),
  ('w219995253', 'abc', 'chhomrong', 'New Chhomrong Guest House and Restaurant', 83.81746, 28.42002, 2.9, '9746064598, 9746065630, 9746065748', 'way/219995253'),
  ('w219995255', 'abc', 'chhomrong', 'Panorama Guest House', 83.81949, 28.41559, 2.3, '9846268792, 9745026176, 9814165498', 'way/219995255'),
  ('w335047954', 'abc', 'sinuwa', 'Sherpa Guesthouse', 83.82998, 28.4283, 5.2, '9756000407', 'way/335047954'),
  ('w350865280', 'abc', 'dovan', 'Tip Top Lodge', 83.87021, 28.47015, 12.4, null, 'way/350865280'),
  ('w350865283', 'abc', 'dovan', 'Annapurna-Approach Lodge', 83.86989, 28.47004, 12.3, null, 'way/350865283'),
  ('w350865285', 'abc', 'dovan', 'Dovan Guest House', 83.86964, 28.46987, 12.3, null, 'way/350865285'),
  ('w425697575', 'abc', 'himalaya', 'Himalaya Hotel and restaurant', 83.88867, 28.48476, 15.4, '9746046109,9756000208', 'way/425697575');
