-- CarDNA — a signed-in user can no longer change their own role or plan (Turn 68)
--
-- Why: the `profiles update own` policy lets a signed-in account update its own row, and the table's
-- column grants gave `authenticated` UPDATE on every column, including `role` and `plan`. So any
-- account could have set its own role to `owner` through the API.
--
-- What this does: removes UPDATE on the two protected columns from `authenticated`, and keeps it on
-- the display fields a user may change (name, and their own timestamps). The console's role and plan
-- changes go through `owner_set_role`, `admin_set_plan` and `admin_set_status`, which are SECURITY
-- DEFINER functions owned by a role that keeps its own rights, so this lock does not stop them.
--
-- Order: run this once, in the Supabase SQL Editor, in a fresh query tab. It is idempotent.
-- It changes no data and contains no secrets.
--
-- Check after running (read-only):
--   select column_name from information_schema.column_privileges
--    where table_name = 'profiles' and grantee = 'authenticated' and privilege_type = 'UPDATE'
--    order by column_name;
--   -- Expect: blocked_at, blocked_reason, created_at, display_name, email, id, updated_at …
--   -- and NOT role, NOT plan, NOT status.
--   -- Then, as the owner in the app: the console's plan and role controls must still save.

begin;

revoke update (role, plan, status, blocked_at, blocked_reason) on public.profiles from authenticated;

commit;
