-- Test Events (ADR 0004) and the soft-launch handover.
--
-- Test Events
--   A Test Event is any Event whose Host is a Test account. It is hidden in the
--   database: only Staff, Test accounts and people already in it (or its Guide)
--   can see it, and only Staff and Test accounts can join it. The share links
--   ask event_is_test() before drawing a card.
--
-- Handover (Claim link)
--   Staff fill in a trek for an organiser they found elsewhere and save it as a
--   draft. The draft is not an Event: nothing about it is public and Synoh is
--   never its Host. Staff send the organiser the draft's claim link. The
--   organiser signs in, checks or changes the trek, and posts it as its Host
--   under every usual rule; claim_draft() then records which Event it became.
--   That record is the only trace of Synoh's part, and only Staff can read it.
--
--   A claim link works once. It stops working 14 days after it was sent, or when
--   the trek's start date arrives in Nepal, whichever is first. Staff can send a
--   new link (the old one stops working), cancel it, or delete an unclaimed
--   draft. An unclaimed draft never becomes a trek on its own.

-- ---------------------------------------------------------------------------
-- Test Events
-- ---------------------------------------------------------------------------

create function public.is_test_account(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user is not null and exists (select 1 from test_accounts where user_id = p_user);
$$;

-- Can the signed-in person (or a signed-out visitor) see this Event?
create function public.can_see_event(p_host uuid, p_event text) returns boolean
language sql stable security definer set search_path = public as $$
  select not is_test_account(p_host)
      or is_staff()
      or is_test_account(auth.uid())
      or exists (select 1 from memberships where event_id = p_event and user_id = auth.uid())
      or exists (select 1 from guide_assignments a join guides g on g.id = a.guide_id
                 where a.event_id = p_event and g.profile_id = auth.uid());
$$;

alter policy "events are public" on public.events using (public.can_see_event(host_id, id));

-- For the share function, which reads with the service role and so skips the policy above.
create function public.event_is_test(p_event text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_test_account(host_id) from events where id = p_event), false);
$$;

-- Only Staff and Test accounts can ask to join or join a Test Event. Checked on the
-- rows themselves so every way in (requests, invites, invite links) is covered.
create function public.test_event_joiners() returns trigger
language plpgsql security definer set search_path = public as $$
declare host uuid;
begin
  select host_id into host from events where id = new.event_id;
  if host is not null and new.user_id <> host and is_test_account(host)
     and not (is_test_account(new.user_id) or coalesce((select is_staff from profiles where id = new.user_id), false)) then
    raise exception 'Trek not found';
  end if;
  return new;
end $$;

create trigger join_requests_test_event before insert on public.join_requests
  for each row execute function public.test_event_joiners();
create trigger memberships_test_event before insert on public.memberships
  for each row execute function public.test_event_joiners();

revoke execute on function public.event_is_test(text) from public, anon, authenticated;
grant execute on function public.event_is_test(text) to service_role;
revoke execute on function public.test_event_joiners() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Handover drafts
-- ---------------------------------------------------------------------------

create table public.event_drafts (
  id uuid primary key default gen_random_uuid(),
  -- Staff's own note: who the trek is for and where they were found.
  for_whom text not null check (char_length(btrim(for_whom)) between 2 and 200),
  -- The trek's fields, as the "Host a trek" form sends them. Checked for real when it is posted.
  fields jsonb not null check (jsonb_typeof(fields) = 'object'),
  -- The Meeting point, or null.
  meeting jsonb check (meeting is null or jsonb_typeof(meeting) = 'object'),
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  status text not null default 'waiting' check (status in ('waiting', 'claimed', 'cancelled')),
  sent_at timestamptz not null default now(),
  expires_at timestamptz not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  claimed_by uuid references public.profiles (id) on delete set null,
  claimed_at timestamptz,
  event_id text unique references public.events (id) on delete set null
);

alter table public.event_drafts enable row level security;
create policy "staff read drafts" on public.event_drafts for select using (public.is_staff());
grant select on public.event_drafts to authenticated;

-- 14 days after sending, or the start of the start date in Nepal, whichever is first.
create function public.draft_expiry(p_sent timestamptz, p_fields jsonb) returns timestamptz
language sql immutable set search_path = public as $$
  select least(p_sent + interval '14 days', ((p_fields ->> 'start_date')::date)::timestamp at time zone 'Asia/Kathmandu');
$$;

create function public.check_draft_fields(p_fields jsonb) returns void
language plpgsql stable set search_path = public as $$
begin
  if char_length(btrim(coalesce(p_fields ->> 'title', ''))) < 3 then raise exception 'Give the trek a name.'; end if;
  if (p_fields ->> 'start_date') is null or (p_fields ->> 'end_date') is null then raise exception 'Pick the dates.'; end if;
  if (p_fields ->> 'start_date')::date <= (now() at time zone 'Asia/Kathmandu')::date then
    raise exception 'Choose a start date after today in Nepal.';
  end if;
end $$;

/** Staff: make a draft (p_id null) or change one nobody has claimed. Returns its id. */
create function public.staff_save_draft(p_id uuid, p_for text, p_fields jsonb, p_meeting jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  d event_drafts%rowtype;
  clean jsonb := p_fields - 'host_id' - 'id' - 'client_id' - 'status' - 'company_id';
begin
  perform require_staff();
  perform check_draft_fields(clean);
  if p_id is null then
    insert into event_drafts (for_whom, fields, meeting, expires_at, created_by)
    values (btrim(p_for), clean, p_meeting, draft_expiry(now(), clean), auth.uid())
    returning * into d;
    perform log_staff('made_draft', 'draft', d.id::text, d.for_whom);
    return d.id;
  end if;

  select * into d from event_drafts where id = p_id for update;
  if not found then raise exception 'Draft not found'; end if;
  if d.status = 'claimed' then raise exception 'This trek was already claimed. Its Host changes it now.'; end if;
  update event_drafts
  set for_whom = btrim(p_for), fields = clean, meeting = p_meeting,
      expires_at = draft_expiry(sent_at, clean), updated_at = now()
  where id = p_id;
  perform log_staff('changed_draft', 'draft', p_id::text, btrim(p_for));
  return p_id;
end $$;

/** Staff: a new claim link. The old one stops working. */
create function public.staff_resend_draft(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare d event_drafts%rowtype;
begin
  perform require_staff();
  select * into d from event_drafts where id = p_id for update;
  if not found then raise exception 'Draft not found'; end if;
  if d.status = 'claimed' then raise exception 'This trek was already claimed.'; end if;
  perform check_draft_fields(d.fields);
  update event_drafts
  set token = replace(gen_random_uuid()::text, '-', ''), status = 'waiting', sent_at = now(),
      expires_at = draft_expiry(now(), d.fields), updated_at = now()
  where id = p_id
  returning token into d.token;
  perform log_staff('resent_draft', 'draft', p_id::text, '');
  return d.token;
end $$;

/** Staff: stop the claim link working. The draft stays, so a new link can be sent. */
create function public.staff_cancel_draft(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_staff();
  update event_drafts set status = 'cancelled', updated_at = now() where id = p_id and status = 'waiting';
  if not found then raise exception 'Only a draft waiting to be claimed can be cancelled.'; end if;
  perform log_staff('cancelled_draft', 'draft', p_id::text, '');
end $$;

/** Staff: delete a draft nobody claimed. A claimed one is kept as the record of the handover. */
create function public.staff_delete_draft(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_staff();
  delete from event_drafts where id = p_id and status <> 'claimed';
  if not found then raise exception 'A claimed trek''s record is kept.'; end if;
  perform log_staff('deleted_draft', 'draft', p_id::text, '');
end $$;

/** Anyone with the link: the trek to claim, or why the link no longer works. */
create function public.draft_for_claim(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select case
       when status = 'claimed' then jsonb_build_object('state', 'claimed')
       when status = 'cancelled' then jsonb_build_object('state', 'cancelled')
       when now() >= expires_at then jsonb_build_object('state', 'expired')
       else jsonb_build_object('state', 'ready', 'fields', fields, 'meeting', meeting, 'expires_at', expires_at)
     end
     from event_drafts where token = p_token),
    jsonb_build_object('state', 'missing'));
$$;

/** The organiser posted the claimed trek: record which Event it became. The link then stops working. */
create function public.claim_draft(p_token text, p_event text) returns void
language plpgsql security definer set search_path = public as $$
declare d event_drafts%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in to claim this trek.'; end if;
  select * into d from event_drafts where token = p_token for update;
  if not found or d.status = 'cancelled' then raise exception 'This link no longer works. Ask the Synoh team for a new one.'; end if;
  if d.status = 'claimed' then
    if d.event_id = p_event and d.claimed_by = auth.uid() then return; end if;  -- a retry
    raise exception 'This trek was already claimed.';
  end if;
  if now() >= d.expires_at then raise exception 'This link has run out. Ask the Synoh team for a new one.'; end if;
  if not exists (select 1 from events where id = p_event and host_id = auth.uid() and created_at > now() - interval '1 day') then
    raise exception 'Post the trek first.';
  end if;
  update event_drafts
  set status = 'claimed', claimed_by = auth.uid(), claimed_at = now(), event_id = p_event, updated_at = now()
  where id = d.id;
end $$;

revoke execute on function public.draft_expiry(timestamptz, jsonb), public.check_draft_fields(jsonb) from public, anon, authenticated;
grant execute on function public.draft_for_claim(text) to anon, authenticated;
grant execute on function public.claim_draft(text, text) to authenticated;
grant execute on function public.staff_save_draft(uuid, text, jsonb, jsonb), public.staff_resend_draft(uuid),
  public.staff_cancel_draft(uuid), public.staff_delete_draft(uuid) to authenticated;
revoke execute on function public.is_test_account(uuid) from public, anon, authenticated;
grant execute on function public.can_see_event(uuid, text) to anon, authenticated;
