-- Poster style: the Host picks how their Event's Poster is laid out.
-- Null keeps the old behaviour (a layout picked by the cover seed), so
-- existing Events look the same until their Host chooses.

alter table public.events
  add column poster_style text check (poster_style in ('photo', 'plain', 'block', 'wash', 'framed'));

grant insert (poster_style) on public.events to authenticated;

-- edit_event: take poster_style too. It changes nothing for members, so it is
-- saved without a notice. Also "where the walk starts" is the Starting point again.
do $$
declare
  src text;
begin
  select pg_get_functiondef('public.edit_event(text, jsonb)'::regprocedure) into src;
  src := replace(src,
    'if p_changes ? ''cover_url'' then n.cover_url := p_changes ->> ''cover_url''; end if;',
    'if p_changes ? ''cover_url'' then n.cover_url := p_changes ->> ''cover_url''; end if;
  if p_changes ? ''poster_style'' then n.poster_style := nullif(p_changes ->> ''poster_style'', ''''); end if;');
  src := replace(src, 'description = n.description, cover_url = n.cover_url,',
    'description = n.description, cover_url = n.cover_url, poster_style = n.poster_style,');
  src := replace(src, '''where the walk starts (now ''', '''the starting point (now ''');
  if position('poster_style = n.poster_style' in src) = 0 or position('n.poster_style := ' in src) = 0 then
    raise exception 'edit_event did not take the poster_style patch';
  end if;
  execute src;
end $$;
