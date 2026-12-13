-- The app is called Synoh now. Earlier migrations wrote the old name into the text of
-- emails and error messages inside functions. Rather than repeat each function here,
-- rewrite every function in the public schema that still says it.
-- Only the display name changes: setting names, job names and addresses stay as they are.
do $$
declare
  f record;
begin
  for f in
    select p.oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and p.prosrc like '%Vailo%'
  loop
    execute replace(pg_get_functiondef(f.oid), 'Vailo', 'Synoh');
  end loop;
end $$;

update public.profiles set name = 'Synoh Team' where name = 'Vailo Team';
