-- Company Reviews: people who went on a trek a company worked on (posted it, sent its
-- guide, or sent porters) say whether they'd use the company again. Same window as
-- other reviews: the day after the trek ends, for 30 days. There is no "review back"
-- for a company, so a review shows on the company page at once. Staff can remove one.

create function public.company_review_tags() returns text[]
language sql immutable as $$
  select array[
    'Well organised', 'Fair price', 'Clear about costs', 'Good porters', 'Good guide', 'Looked after us', 'Easy to reach',
    'Disorganised', 'Hidden costs', 'Hard to reach', 'Porters overloaded', 'Late or no-show'
  ];
$$;

create table public.company_reviews (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies (id) on delete cascade,
  event_id text not null references public.events (id) on delete cascade,
  reviewer_id uuid not null references public.profiles (id) on delete cascade,
  would_again boolean not null,
  tags text[] not null default '{}' check (cardinality(tags) <= 3 and tags <@ public.company_review_tags()),
  body text not null default '' check (char_length(body) <= 1000),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references auth.users (id) on delete set null,
  unique (company_id, event_id, reviewer_id)
);
create index company_reviews_company_idx on public.company_reviews (company_id, created_at desc);

alter table public.company_reviews enable row level security;
create policy "reviewers and Staff see company reviews" on public.company_reviews for select
  using (reviewer_id = auth.uid() or public.is_staff());
revoke all on public.company_reviews from anon, authenticated;
grant select on public.company_reviews to authenticated;

/** Companies that worked on a trek, and how: posted it, sent its guide, or sent its porters. */
create function public.event_companies(p_event text)
returns table (company_id uuid, company_name text, company_slug text, roles text[])
language sql stable security definer set search_path = public as $$
  with parts as (
    select e.company_id as id, 'posted' as role from events e where e.id = p_event and e.company_id is not null
    union all
    select a.company_id, 'guide' from guide_assignments a where a.event_id = p_event and a.company_id is not null
    union all
    select o.company_id, 'porters' from porter_requests r join porter_offers o on o.id = r.accepted_offer
    where r.event_id = p_event and r.status = 'filled'
  )
  select c.id, c.name, c.slug, array_agg(distinct p.role order by p.role)
  from parts p join companies c on c.id = p.id
  where c.removed_at is null
  group by c.id, c.name, c.slug;
$$;

create function public.write_company_review(p_company uuid, p_event text, p_would_again boolean, p_tags text[], p_body text default '')
returns void
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  c companies%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  perform check_standing('review');
  select * into e from events where id = p_event;
  if not found then raise exception 'Trek not found'; end if;
  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if current_date <= e.end_date then raise exception 'Reviews open the day after the trek ends.'; end if;
  if current_date > e.end_date + 30 then raise exception 'Reviews close 30 days after the trek.'; end if;
  if not trekked_in(auth.uid(), p_event) then raise exception 'Only people who went on this trek can review it.'; end if;
  if not exists (select 1 from event_companies(p_event) x where x.company_id = p_company) then
    raise exception 'This company did not work on this trek.';
  end if;
  if is_company_manager(p_company) or exists (
    select 1 from company_guides cg join guides g on g.id = cg.guide_id
    where cg.company_id = p_company and g.profile_id = auth.uid() and cg.confirmed_at is not null
  ) then
    raise exception 'You can''t review a company you work for.';
  end if;
  if cardinality(coalesce(p_tags, '{}')) > 3 then raise exception 'Pick up to 3 tags.'; end if;
  if not coalesce(p_tags, '{}') <@ company_review_tags() then raise exception 'Pick tags from the list.'; end if;

  begin
    insert into company_reviews (company_id, event_id, reviewer_id, would_again, tags, body)
    values (p_company, p_event, auth.uid(), p_would_again, coalesce(p_tags, '{}'), left(btrim(coalesce(p_body, '')), 1000));
  exception when unique_violation then
    raise exception 'You already reviewed this company for this trek.';
  end;

  select * into c from companies where id = p_company;
  perform notify(m.user_id, 'company', p_event, left(c.name || ' got a review for ' || e.title, 200), 'It shows on your company page.')
  from company_managers m where m.company_id = p_company;
end $$;

/** A company's reviews for its public page: the reviewer's first name only, and the trek's month. */
create function public.company_reviews_public(p_company uuid)
returns table (id bigint, first_name text, avatar_url text, would_again boolean, tags text[], body text, trek_title text, trek_end date, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, first_name(r.reviewer_id), p.avatar_url, r.would_again, r.tags, r.body, e.title, e.end_date, r.created_at
  from company_reviews r
  join profiles p on p.id = r.reviewer_id
  join events e on e.id = r.event_id
  where r.company_id = p_company and r.removed_at is null
    and (not is_test_account(r.reviewer_id) or is_test_account(auth.uid()) or is_staff())
  order by r.created_at desc
  limit 100;
$$;

/** Staff take down a company review that breaks the rules. */
create function public.staff_remove_company_review(p_review bigint, p_removed boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_staff();
  update company_reviews
  set removed_at = case when p_removed then now() end, removed_by = case when p_removed then auth.uid() end
  where id = p_review;
end $$;

revoke execute on function public.event_companies(text), public.write_company_review(uuid, text, boolean, text[], text),
  public.company_reviews_public(uuid), public.staff_remove_company_review(bigint, boolean) from public, anon;
grant execute on function public.event_companies(text), public.write_company_review(uuid, text, boolean, text[], text),
  public.staff_remove_company_review(bigint, boolean) to authenticated;
grant execute on function public.company_reviews_public(uuid) to anon, authenticated;
grant execute on function public.company_review_tags() to anon, authenticated;

-- Dates are checked in Nepal, like every other review.
alter function public.write_company_review(uuid, text, boolean, text[], text) set timezone to 'Asia/Kathmandu';
