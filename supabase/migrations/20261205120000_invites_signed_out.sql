-- Trek pages load a trek together with its member invites. Signed-out visitors had no
-- read grant on the table, so the whole load was refused. They get the grant; the row
-- rule still shows invites only to the host and the invited person, so they see none.
grant select on public.member_invites to anon;
