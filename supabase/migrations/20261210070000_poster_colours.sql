-- Poster colours: the Host can pick the poster colour (the frame, the block or
-- the wash) and the text colour. Null means the style's default.
-- "Just the photo" is dropped as a Poster style; any Event using it becomes Photo.

update public.events set poster_style = 'photo' where poster_style = 'plain';
alter table public.events drop constraint if exists events_poster_style_check;
alter table public.events add constraint events_poster_style_check
  check (poster_style in ('photo', 'block', 'wash', 'framed'));

alter table public.events
  add column poster_color text check (poster_color ~ '^#[0-9A-F]{6}$'),
  add column poster_text_color text check (poster_text_color ~ '^#[0-9A-F]{6}$');

grant insert (poster_color, poster_text_color) on public.events to authenticated;

-- edit_event takes both, saved without a notice like the style.
do $$
declare
  src text;
begin
  select pg_get_functiondef('public.edit_event(text, jsonb)'::regprocedure) into src;
  src := replace(src,
    'if p_changes ? ''poster_style'' then n.poster_style := nullif(p_changes ->> ''poster_style'', ''''); end if;',
    'if p_changes ? ''poster_style'' then n.poster_style := nullif(p_changes ->> ''poster_style'', ''''); end if;
  if p_changes ? ''poster_color'' then n.poster_color := nullif(p_changes ->> ''poster_color'', ''''); end if;
  if p_changes ? ''poster_text_color'' then n.poster_text_color := nullif(p_changes ->> ''poster_text_color'', ''''); end if;');
  src := replace(src, 'poster_style = n.poster_style,',
    'poster_style = n.poster_style, poster_color = n.poster_color, poster_text_color = n.poster_text_color,');
  if position('poster_text_color = n.poster_text_color' in src) = 0 or position('n.poster_color := ' in src) = 0 then
    raise exception 'edit_event did not take the poster colour patch';
  end if;
  execute src;
end $$;
