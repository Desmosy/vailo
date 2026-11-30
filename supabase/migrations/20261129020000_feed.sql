-- Members-only photo feed: posts, likes and comments.
-- Nothing here is readable without signing in, including the photos.

create table public.posts (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Path of the photo in the private "posts" bucket, or "art:<key>" for a library picture.
  image_url text not null check (char_length(image_url) between 3 and 400),
  caption text not null default '' check (char_length(caption) <= 1000),
  trek_id text references public.treks (id) on delete set null,
  created_at timestamptz not null default now()
);
create index posts_created_idx on public.posts (created_at desc);

create table public.post_likes (
  post_id bigint not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table public.post_comments (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 600),
  created_at timestamptz not null default now()
);
create index post_comments_post_idx on public.post_comments (post_id, created_at);

alter table public.posts enable row level security;
alter table public.post_likes enable row level security;
alter table public.post_comments enable row level security;

create policy "members read posts" on public.posts for select to authenticated using (true);
create policy "post as yourself" on public.posts for insert to authenticated with check (auth.uid() = user_id);
create policy "delete own post" on public.posts for delete to authenticated using (auth.uid() = user_id);

create policy "members read likes" on public.post_likes for select to authenticated using (true);
create policy "like as yourself" on public.post_likes for insert to authenticated with check (auth.uid() = user_id);
create policy "unlike" on public.post_likes for delete to authenticated using (auth.uid() = user_id);

create policy "members read comments" on public.post_comments for select to authenticated using (true);
create policy "comment as yourself" on public.post_comments for insert to authenticated with check (auth.uid() = user_id);
create policy "delete own comment" on public.post_comments for delete to authenticated using (auth.uid() = user_id);

grant select, insert, delete on public.posts, public.post_likes, public.post_comments to authenticated;

-- Private bucket: photos are only served through short-lived signed links.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('posts', 'posts', false, 8388608, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "members view post photos" on storage.objects for select to authenticated
  using (bucket_id = 'posts');
create policy "upload own post photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'posts' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "delete own post photos" on storage.objects for delete to authenticated
  using (bucket_id = 'posts' and (storage.foldername(name))[1] = auth.uid()::text);
