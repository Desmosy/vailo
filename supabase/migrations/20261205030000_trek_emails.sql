-- Emails for launch: the few notifications people must not miss, plus a nudge
-- to Staff when something new is waiting. Everything goes through
-- email_outbox and deliver_email_outbox() (safety migration), which the
-- vailo-safety-mail job runs every minute.
--
--   * Trek emails ("notice"), copied from these notifications when they're made:
--       request_new       host: someone asked to join
--       request_approved  joiner: you're in
--       big_change        members: dates, route or guide changed, reconfirm
--       cancelled         members and people waiting: the trek was cancelled
--       reconfirm         members: 3 days to go, still coming?
--       guide_reconfirm   the guide: 3 days to go, still guiding?
--     Everything else stays in the app only. People turn trek emails off in
--     their profile (profile_private.email_updates); each email says where.
--   * Staff emails ("staff"): a new report, appeal, citizenship card or guide
--     licence. At most one every 30 minutes per Staff member, with a link to
--     the Staff area. Not affected by email_updates.
--   * Delivery: app_settings email_provider = 'resend' sends through the Resend
--     API with the key stored in Supabase Vault as 'resend_api_key':
--       select vault.create_secret('re_...', 'resend_api_key');
--     'mailpit' (local) is unchanged. Sign-in codes are sent by Supabase Auth,
--     not by this outbox: set Resend as Auth's SMTP sender as well.

alter table public.profile_private add column email_updates boolean not null default true;

alter table public.email_outbox drop constraint email_outbox_kind_check;
alter table public.email_outbox add constraint email_outbox_kind_check check (kind in ('plan', 'notice', 'staff'));
create index email_outbox_staff_idx on public.email_outbox (to_email, created_at) where kind = 'staff';

-- ---------------------------------------------------------------------------
-- delivery
-- ---------------------------------------------------------------------------

create or replace function public.deliver_email_outbox()
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  provider text := setting('email_provider');
  url text := setting('email_send_url');
  sender text := coalesce(setting('email_from'), 'hello@vailo.app');
  api_key text;
  m email_outbox%rowtype;
  from_name text;
  req bigint;
begin
  if provider is null then return; end if;
  if provider = 'resend' then
    url := coalesce(url, 'https://api.resend.com/emails');
    select decrypted_secret into api_key from vault.decrypted_secrets where name = 'resend_api_key';
    if api_key is null then return; end if;
  elsif url is null then
    return;
  end if;

  for m in select * from email_outbox where sent_at is null order by created_at limit 50 for update skip locked loop
    from_name := case m.kind when 'plan' then 'Synoh safety' when 'staff' then 'Synoh Staff' else 'Synoh' end;
    if provider = 'mailpit' then
      select net.http_post(
        url := url,
        body := jsonb_build_object(
          'From', jsonb_build_object('Email', sender, 'Name', from_name),
          'To', jsonb_build_array(jsonb_build_object('Email', m.to_email, 'Name', m.to_name)),
          'Subject', m.subject,
          'Text', m.body
        ),
        headers := '{"Content-Type": "application/json"}'::jsonb
      ) into req;
    elsif provider = 'resend' then
      select net.http_post(
        url := url,
        body := jsonb_build_object(
          'from', from_name || ' <' || sender || '>',
          'to', jsonb_build_array(m.to_email),
          'subject', m.subject,
          'text', m.body
        ),
        headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || api_key)
      ) into req;
    else
      continue;
    end if;
    update email_outbox set sent_at = now(), request_id = req where id = m.id;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- trek emails
-- ---------------------------------------------------------------------------

create function public.queue_notice_email()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  addr text;
  who text;
  app text := coalesce(setting('app_url'), 'https://vailo.app');
begin
  if new.kind not in ('request_new', 'request_approved', 'big_change', 'cancelled', 'reconfirm', 'guide_reconfirm') then
    return null;
  end if;
  if not coalesce((select email_updates from profile_private where id = new.user_id), true) then
    return null;
  end if;
  select u.email, coalesce(p.name, '') into addr, who
  from auth.users u left join profiles p on p.id = u.id
  where u.id = new.user_id;
  if addr is null or addr not like '%@%' then return null; end if;

  insert into email_outbox (kind, to_email, to_name, subject, body, event_id, user_id)
  values (
    'notice', addr, who, left(new.title, 200),
    left(
      case when btrim(new.body) <> '' then new.body || E'\n\n' else '' end
      || case when new.kind = 'request_new' then E'Answer within 72 hours, or the request runs out.\n\n' else '' end
      || case when new.event_id is not null then 'Open the trek: ' || app || '/t/' || new.event_id || E'\n\n' else '' end
      || E'--\nTo stop trek emails, turn them off in your profile: ' || app || '/profile',
      8000),
    new.event_id, new.user_id
  );
  return null;
end $$;

create trigger notifications_email
  after insert on public.notifications
  for each row execute function public.queue_notice_email();

-- ---------------------------------------------------------------------------
-- Staff emails
-- ---------------------------------------------------------------------------

create function public.queue_staff_email()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  what text;
  app text := coalesce(setting('app_url'), 'https://vailo.app');
begin
  what := case tg_table_name
    when 'reports' then 'a report'
    when 'appeals' then 'an appeal'
    when 'id_reviews' then 'a citizenship card to check'
    when 'guides' then 'a guide licence to check'
  end;
  if tg_table_name = 'guides' then
    -- Nested: plpgsql would look up licence_status on reports rows too.
    if new.licence_status <> 'pending' then return null; end if;
  end if;

  insert into email_outbox (kind, to_email, to_name, subject, body)
  select 'staff', u.email, p.name, 'Something new in the Staff queue',
         'There is ' || what || E' waiting. We said we would answer within 12 hours.\n\n'
         || 'Open the Staff area: ' || app || '/staff'
  from profiles p join auth.users u on u.id = p.id
  where p.is_staff and u.email like '%@%'
    -- One nudge every 30 minutes is enough: the Staff area shows the rest.
    and not exists (select 1 from email_outbox o
                    where o.kind = 'staff' and o.to_email = u.email and o.created_at > now() - interval '30 minutes');
  return null;
end $$;

create trigger reports_staff_email after insert on public.reports
  for each row execute function public.queue_staff_email();
create trigger appeals_staff_email after insert on public.appeals
  for each row execute function public.queue_staff_email();
create trigger id_reviews_staff_email after insert on public.id_reviews
  for each row execute function public.queue_staff_email();
create trigger guides_staff_email after insert on public.guides
  for each row execute function public.queue_staff_email();

revoke execute on function public.queue_notice_email() from anon, authenticated, public;
revoke execute on function public.queue_staff_email() from anon, authenticated, public;
