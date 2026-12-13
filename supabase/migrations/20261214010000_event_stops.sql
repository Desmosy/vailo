-- The host's own stops along the way, for the altitude chart on the trek page.
-- Null: the trek shows its well-known route's usual stops, or no chart at all.

-- Each stop is [place, metres]: a short name and a whole number of metres.
create function public.valid_stops(p jsonb) returns boolean
language sql immutable set search_path = public as $$
  select p is null or (
    jsonb_typeof(p) = 'array' and jsonb_array_length(p) between 2 and 20
    and not exists (
      select 1 from jsonb_array_elements(p) s
      where jsonb_typeof(s) <> 'array' or jsonb_array_length(s) <> 2
        or jsonb_typeof(s -> 0) <> 'string' or char_length(s ->> 0) not between 1 and 60
        or jsonb_typeof(s -> 1) <> 'number' or (s ->> 1) !~ '^[0-9]{1,4}$' or (s ->> 1)::int > 8849
    )
  );
$$;

alter table public.events add column stops jsonb check (public.valid_stops(stops));
grant insert (stops) on public.events to authenticated;

-- edit_event takes the stops, saved without a notice like the poster.
do $$
declare
  src text;
begin
  select pg_get_functiondef('public.edit_event(text, jsonb)'::regprocedure) into src;
  src := replace(src,
    'if p_changes ? ''poster_text_color'' then n.poster_text_color := nullif(p_changes ->> ''poster_text_color'', ''''); end if;',
    'if p_changes ? ''poster_text_color'' then n.poster_text_color := nullif(p_changes ->> ''poster_text_color'', ''''); end if;
  if p_changes ? ''stops'' then n.stops := nullif(p_changes -> ''stops'', ''null''::jsonb); end if;');
  src := replace(src, 'poster_text_color = n.poster_text_color,', 'poster_text_color = n.poster_text_color, stops = n.stops,');
  if position('stops = n.stops' in src) = 0 or position('n.stops := ' in src) = 0 then
    raise exception 'edit_event did not take the stops patch';
  end if;
  execute src;
end $$;
