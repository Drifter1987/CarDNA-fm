-- CarDNA — the decode cache's write permission, taken away from the browser (D-17, Turn 57)
--
-- Why: `public.decode_cache` is read by everyone, because `report.html` is public. Its write policy
-- asked for one thing — `char_length(vin) = 17` — so any signed-in account could POST an arbitrary
-- `payload` for any valid VIN and have it served to visitors. The only honest writer is the
-- `cardna-decode` edge function (`supabase/functions/cardna-decode/index.ts`), which asks NHTSA
-- itself and writes with the service key. After this file, that is the only write path.
--
-- ORDER MATTERS. Deploy the edge function FIRST, then run this. The other way round, a signed-in
-- decode files nothing until the function exists: the decoder still answers from NHTSA in the page,
-- so nothing breaks, but the cache stops filling.
--
-- What a visitor keeps: reading (`decode_cache_read` and the `select` grant), so `report.html` and
-- the decoder still answer from the cache. Nothing else in the app writes this table.
--
-- Idempotent. Run in Supabase -> SQL Editor. Contains no secrets.

begin;

-- 1. The write policies go. `decode_cache_read` stays, so the public report keeps working.
drop policy if exists decode_cache_insert on public.decode_cache;
drop policy if exists decode_cache_update on public.decode_cache;
drop policy if exists decode_cache_delete on public.decode_cache;

alter table public.decode_cache enable row level security;

drop policy if exists decode_cache_read on public.decode_cache;
create policy decode_cache_read on public.decode_cache
  for select to anon, authenticated
  using (true);

-- 2. The grants go with them. `service_role` keeps its own, so the edge function still writes.
revoke insert, update, delete on public.decode_cache from anon, authenticated;
grant select on public.decode_cache to anon, authenticated;

commit;

-- Check afterwards (read-only):
--   select policyname, cmd, roles from pg_policies
--    where tablename = 'decode_cache' order by policyname;
--   -- Expect exactly one row: decode_cache_read, SELECT, {anon,authenticated}.
--
--   select grantee, privilege_type from information_schema.role_table_grants
--    where table_name = 'decode_cache' order by grantee, privilege_type;
--   -- Expect SELECT for anon and authenticated; no INSERT or UPDATE for either.
