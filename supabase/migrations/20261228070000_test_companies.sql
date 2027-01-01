-- A company made by a Test account is a Test company: like a Test Event, only Staff,
-- its managers and other Test accounts see it. It stays off /companies, its page and the sitemap.

create function public.can_see_company(p_creator uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not is_test_account(p_creator) or is_test_account(auth.uid());
$$;
grant execute on function public.can_see_company(uuid) to anon, authenticated;

drop policy "companies are public" on public.companies;
create policy "companies are public" on public.companies for select
  using (
    public.is_staff() or public.is_company_manager(id)
    or (removed_at is null and public.can_see_company(created_by))
  );
