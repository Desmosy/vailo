-- Signed-out visitors can read the public questions on a trek page, as the page says.
-- The read rule on messages calls blocked_with(), which only signed-in people were allowed
-- to run, so the whole query failed for visitors. With nobody signed in it always answers
-- false, so this opens nothing else: group chat still needs a place on the trek.
grant execute on function public.blocked_with(uuid) to anon;
