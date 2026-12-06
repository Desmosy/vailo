-- 1. Hide a post: it leaves your feed and nobody is told. Softer than blocking the person.
-- 2. Feature requests and other notes sent to the team from inside the app.

create table public.hidden_posts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id bigint not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
alter table public.hidden_posts enable row level security;
create policy "own hidden posts" on public.hidden_posts for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, delete on public.hidden_posts to authenticated;

drop policy "members read posts" on public.posts;
create policy "members read posts" on public.posts for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_staff()
    or (
      removed_at is null
      and not public.blocked_with(user_id)
      and not exists (select 1 from public.hidden_posts h where h.post_id = posts.id and h.user_id = auth.uid())
    )
  );

create table public.feedback (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null default 'idea' check (kind in ('idea', 'problem', 'other')),
  body text not null check (char_length(body) between 5 and 2000),
  created_at timestamptz not null default now()
);
create index feedback_created_idx on public.feedback (created_at desc);
alter table public.feedback enable row level security;
create policy "send feedback as yourself" on public.feedback for insert to authenticated
  with check (user_id = auth.uid());
create policy "read own feedback, staff read all" on public.feedback for select to authenticated
  using (user_id = auth.uid() or public.is_staff());
grant select on public.feedback to authenticated;
grant insert (kind, body) on public.feedback to authenticated;

-- At most 10 notes a day from one person.
create function public.feedback_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from feedback where user_id = new.user_id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'That is a lot of notes for one day. Try again tomorrow.';
  end if;
  return new;
end $$;
create trigger feedback_limit before insert on public.feedback
  for each row execute function public.feedback_limit();
