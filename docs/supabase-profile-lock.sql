-- CarDNA — a signed-in user can no longer change their own role, plan or status (Turn 68, corrected Turn 69)
--
-- Why: the `profiles update own` policy lets a signed-in account update its own row, and `authenticated`
-- held a TABLE-LEVEL UPDATE grant, which covers every column. A column REVOKE does not remove a table-level
-- grant in Postgres, so the first attempt (Turn 68) changed nothing: the live read still listed role, plan
-- and status (Turn 69). So a signed-in account could set its own role to `owner` through the API.
--
-- What this does: removes the table-level UPDATE from `authenticated`, then grants UPDATE back on the one
-- column the app writes from the browser, `display_name`. Role, plan, status and the blocking columns can no
-- longer be changed by a signed-in account. The console's changes go through `owner_set_role`,
-- `admin_set_plan` and `admin_set_status`, which are SECURITY DEFINER functions owned by a role that keeps
-- its own rights, so they are not stopped.
--
-- Order: run this once, in the Supabase SQL Editor, in a fresh query tab. It changes no data and holds no
-- secrets. It is safe to run twice.
--
-- Check afterwards (read-only):
--   select column_name from information_schema.column_privileges
--    where table_name = 'profiles' and grantee = 'authenticated' and privilege_type = 'UPDATE'
--    order by column_name;
--   -- Expect exactly one row: display_name.
--
--   select privilege_type from information_schema.role_table_grants
--    where table_name = 'profiles' and grantee = 'authenticated' and privilege_type = 'UPDATE';
--   -- Expect no rows: the table-level UPDATE is gone.
--
-- Then, as the owner in the app: the console's plan and role controls must still save (a test that changes a
-- real account, so do it with the owner's go-ahead).

begin;

revoke update on public.profiles from authenticated;
grant update (display_name) on public.profiles to authenticated;

commit;
