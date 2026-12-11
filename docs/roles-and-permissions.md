# Roles and permissions — what each role may do, and how well it is enforced

This is the record of the access model as the code states it, graded for how well the **database** enforces
each rule. A rule enforced only in the page is a convenience, not a control: anyone with a browser can call the
API directly. Grades are 0–10 on enforcement, with the evidence named. Nothing here was run against the live
database; it is read from the repository and from the app's own calls.

## The roles

The database default is `member`, which the app treats as `user`. Three roles exist.

| Role | Who | What it is for |
|---|---|---|
| `user` | every customer | the app: decode, garage, vault, exports, the plan's limits |
| `admin` | staff granted the role by the owner | the console: accounts, plans up to Workshop, blocking, activity |
| `owner` | the owner account only | everything, including roles, Business plans and the "log in as" view |

## What each role may do

| Capability | user | admin | owner | Where it is enforced |
|---|---|---|---|---|
| Decode a VIN (free, cache-first) | yes, within the Free allowance | yes | yes | page + `cardna_decode_usage` (count is server-side) |
| Save vehicles to the garage | yes, up to the plan's cap | yes | yes | **database trigger `cardna_vehicle_cap`** (Free 1, Pro 5, Workshop 25, Business unlimited) |
| Vault and recent lookups (own rows) | yes | yes | yes | RLS on `cardna_cloud` (own rows only) |
| Read own profile | yes | yes | yes | RLS on `profiles` (not verified here) |
| Read the activity log (`events`) | own rows only | all rows | all rows | **RLS `cardna_events_staff_read`** using `cardna_is_staff()` |
| Read the waitlist | no | yes | yes | RLS `waitlist_staff_read` using `cardna_is_staff()` |
| Export garage data | by plan (Free: Markdown) | by plan | by plan | page only (`canExport`) — a convenience, see below |
| Grant a plan | no | up to Workshop | up to Business | **`admin_set_plan` — definition not in the repository** |
| Change a role | no | no | yes | **`owner_set_role` — definition not in the repository** |
| Block an account | no | yes | yes | **`admin_set_status` — definition not in the repository** |
| Log in as an account (read-only view) | no | no | only `drifter_87@live.com` | **`cardna_act_as` — database refuses any other role or address** |
| Delete own account | yes (not the owner) | yes (not the owner) | refused | **`cardna_delete_my_account` — refuses `owner` in the database** |
| Use the cache write path | no (the browser has no insert or update) | no | no | **grants revoked (`supabase-cache-lock.sql`); only the edge function writes** |

## Grades

| Area | Grade | Why |
|---|---|---|
| Owner-only views and the "log in as" view | **9** | Enforced in the database by role **and** address (`cardna_act_as`); every use is audited to `events`. |
| Account deletion | **9** | Refused for `owner` in the database; the function is defined identically in both SQL files (fixed Turn 64). |
| Saved-vehicle cap | **8** | Enforced by a trigger, so the page cannot exceed it. Lost a point: the cap is a counted value, not a row lock, so two parallel saves could race. |
| Cache write (no browser writes) | **9** | Grants revoked and a policy-level read only (`supabase-cache-lock.sql`); verified by the grant query in Turn 58. |
| Staff read of activity and waitlist | **8** | RLS on `cardna_is_staff()`. Lost a point: the staff check reads `profiles.role` at call time, so it is only as safe as the profile's own protection (below). |
| Plan, role and blocking changes (`admin_set_plan`, `owner_set_role`, `admin_set_status`) | **3** | The rules (admin up to Workshop, only the owner sets roles, only the owner grants Business, staff may block) are stated and mirrored in the page, **but the three functions are not defined in any SQL file in the repository.** Their enforcement cannot be checked from here. The console's own checks are a convenience, and the page's comment says so. |
| Profile self-protection (can a user change their own `role` or `plan`?) | **unverified — graded 2** | No `profiles` update policy and no guard trigger appear in any SQL file. `updateProfile()` sends a PATCH to `profiles` with the user's own token, and the page sends only display fields, but the database is the rule, and the rule is not in the repository. **If `profiles` allows an authenticated user to update their own row without a column guard, a user could set their own role to `owner`.** This is the single most serious open question in the access model. |
| Page-level gates (`PUBLIC_PAGES`, the nav, the chip) | **6** | A convenience: the gate and the hidden console link keep ordinary visitors away, but any signed-out person can read the public pages' data, and the console's data is protected only by RLS. |
| Export by plan | **4** | Enforced in the page only (`canExport`). The data itself is the user's own, so the risk is commercial (a free user getting XLSX), not a privacy breach. |

**Overall: about 6.5 / 10.** Strong where the database enforces (owner-only views, deletion, the cache, the cap). Weakest exactly where it matters most: the functions that change roles and plans are not in the repository, and the profile self-protection is not visible. Until both are checked in the live database, the honest grade for role escalation is **3**.

## The one check that closes it

Run in the Supabase SQL Editor (read-only):

```sql
-- 1. The two functions that change roles and plans: do they exist, and what do they check?
select proname, pg_get_functiondef(oid)
  from pg_proc
 where proname in ('admin_set_plan', 'owner_set_role', 'admin_set_status');

-- 2. Can an authenticated user update their own profiles row? Which policies exist?
select policyname, cmd, roles, qual, with_check
  from pg_policies
 where tablename = 'profiles'
 order by policyname;

-- 3. Is there a guard trigger on profiles that protects role and plan?
select tgname, pg_get_triggerdef(oid)
  from pg_trigger
 where tgrelid = 'public.profiles'::regclass and not tgisinternal;
```

What a safe result looks like:

- Query 1 returns both functions. Each starts with a check that the caller's role is `owner` (for `owner_set_role`) or `owner`/`admin` with the Business rule (for `admin_set_plan`), and each is `security definer` with a fixed `search_path`.
- Query 2 shows **no** `UPDATE` policy that lets a user change their own row, or one whose `with_check` cannot change `role` or `plan`.
- Query 3 shows a trigger that refuses a change to `role` or `plan` by anyone but the owner or service role.

If query 2 shows an unrestricted self-update, a user can make themselves owner. Fix that first (a `with_check` that pins `role` and `plan`, or a guard trigger), before anything else.

## What must be copied into the repository

The two functions are the enforcement for the console's most sensitive controls, and they exist only in the live
database. They should be recorded as a file (`docs/supabase-roles.sql`), with the query 2 and 3 policies, so the
access model is reviewable and re-runnable like the rest of the schema. That file is not written here, because its
exact text has to come from the database, not from memory.

## Assumptions and limits

- Grades read the repository, the app's calls and the SQL the owner has run. Nothing was executed against the live database from this chat.
- The owner's role, address and the "log in as" rule were verified in the browser (Turn 47 and Turn 56).
- Page-level checks are conveniences; the grades above weight the database, as the project's principle requires.
