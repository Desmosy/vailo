-- Which well-known route a trek follows (if any), and saved treks.

alter table public.treks add column route_key text check (route_key is null or char_length(route_key) <= 40);

create table public.saves (
  user_id uuid not null references public.profiles (id) on delete cascade,
  trek_id text not null references public.treks (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, trek_id)
);

alter table public.saves enable row level security;

create policy "see own saves" on public.saves for select using (auth.uid() = user_id);
create policy "save a trek" on public.saves for insert with check (auth.uid() = user_id);
create policy "unsave a trek" on public.saves for delete using (auth.uid() = user_id);

grant select, insert, delete on public.saves to authenticated;
