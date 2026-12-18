# DealerACQ roadmap & running checklist

The master to-do list from the November 2026 deep dive. Check items off (`[x]`) as they ship,
and add new items as they come up. Nothing here is deleted. Finished items stay checked so
there is a record.

**Last updated:** 2026-12-14

**Legend:** 🔒 security · 🧰 operations · 📄 legal/trust · 🚗 product · 💵 business

---

## Phase 1: Security fixes (✅ LIVE on dealeracq.com since 2026-11-30)

- [x] 🔒 **1. Lock down the anonymous "pending sale" function.** `maybeNudgeAcquirePendingSale` now requires a signed-in, active, non-View-Only user with access to that store, who can see a matching deal. The actor comes from the session. Deal entry is unchanged.
- [x] 🔒 **2. Admin hierarchy and account-takeover loophole.**
  - The user-edit forms use the user ID from the database, never the hidden form field.
  - Owner admin rows can't be changed through the app or API, only directly in the database.
  - Only owner admins (with MFA) can change platform admin accounts.
  - Enforced in the app and in the database (migration `20261130160905`).
- [x] 🔒 **3. Close the login-link open redirect.** `safeNextPath()` in `app/auth/callback/route.ts`. Tested: `//evil`, `/\evil`, `https://evil` and encoded variants all stay on-site.
- [x] 🔒 **4. Remove the risky profile rules from the repo.**
  - The insert policy is dropped, and a database guard blocks any profile creation except by the server.
  - The re-run scripts and loose SQL files are deleted, and `schema.sql` is marked "do not run".
- [x] 🔒 **5. Next.js 14.2.5 → 14.2.35, and `xlsx` 0.18.5 → 0.20.3** (official SheetJS CDN build). The upload parser's output is identical field by field on `.xlsx`, `.xls`, vAuto CSV and template CSV samples. Type check and production build pass.
- [x] 🔒 **6. "Disable user" really locks people out.** It bans the Supabase Auth login (no sign-in, and sessions die within an hour), on top of RLS cutting data access immediately. Re-enable, re-invite or approve lifts the ban (`lib/auth/account-lock.ts`).
- [x] 🔒 **7. MFA required for all platform admins and owner admins**, in the app (`lib/mfa.ts`, MFA routes) and in the database (`is_platform_admin()` requires aal2).
- [x] 🧰 **Tested.**
  - Type check and production build pass.
  - Main pages load.
  - The redirect tests pass.
  - The database changes passed 22 tests on the live database inside a forced rollback (nothing saved).
  - **Found and fixed:** the live profile guard referenced a missing `is_impersonating` column, so every API profile update failed.
- [x] 🧰 **Self-host the fonts.** Vercel builds started failing in Next's Google Fonts loader: Google's response to Vercel's build servers can't be parsed. That code is identical in 14.2.5 and 14.2.35, so production was only building from cache. The fonts now come from `lib/fonts` through `lib/da-fonts.ts` (same families and weights, no Google requests).
- [x] 🚀 **Went live 2026-11-30.**
  - Migration `20261130160905` applied and verified.
  - `main` deployed (`dpl_C83KNMSgf2kDzBUvBp521ugMkk2e`, rollback candidate `dpl_GfFdrNHa4JVqjvWMAmXW1QWvw8SC`).
  - Security advisor shows no new findings; all remaining ones are Phase 2 items.
  - Open-redirect fix verified on www.dealeracq.com.
- [x] 🧰 **Smoke test.**
  - MFA login and Admin → Users: confirmed by Dylan.
  - Real deal DHL1059 (Linn, 11/30, entered by jvan) saved correctly: department, salesperson, trade, created-by, history.
- [x] 🐞 **Fix: Acquire "Pending Sale" auto-move broke in Phase 1** (live 11/30, `e1e8f738`).
  - `findMatchingDeal` sorted by the nonexistent `deals.updated_at`, so it always failed silently. Phase 1's new safety check relied on it, so the auto-move stopped.
  - Fixed to sort by `created_at`, and errors are now logged.
  - Only DHL1059 was affected. It was moved Recon → Pending Sale by hand, with a history note.
  - **Lesson:** test cross-feature side effects (deal → Acquire) end to end before go-live.
- [ ] 🧰 **Confirm the auto-move on the next real deal that matches an Acquire car** (first one after the fix).
- [x] 🧰 After go-live: real vAuto uploads for Linn and Centralia on 11/30. All 35 fields filled at the same rates as 11/28 (old library).
- [ ] 🧰 Let Claude Code push to GitHub, or keep running the push commands by hand. The auto-mode safety check blocks `git push`.
- [ ] 🧰 Small cleanup: `/app/*` pages log a harmless `Cannot read properties of null (reading 'id')` when a logged-out visitor is redirected (`user!.id` in page files). Add an early redirect.

---

## Phase 2: Security, before the first paying customer

**Decisions (2026-11-30):**
- Remove "view as user" instead of rebuilding it, and prove permissions with an automated test suite.
- Canceled or deactivated groups and stores **lose access immediately**.
- Rate limits use **Upstash via the Vercel Marketplace**.
- Ship in **3 batches**, each tested and approved before going live.

### Batch 1: database and code fixes (✅ LIVE on dealeracq.com since 2026-11-30)

**Test results:**
- Permission suite before Batch 1: 28 pass, 11 fail (the gaps below).
- After Batch 1: **41/41 pass**, including real-user checks (a Jim Butler View Only user and a group admin keep the same stores).

**Items:**
- [x] 🔒 **"View as user" (impersonation) removed.**
  - `lib/impersonation.ts`, `app/admin/impersonation-actions.ts` and the banner are deleted. `lib/view-only.ts` keeps the View Only checks.
  - A leftover cookie is cleared on sign-out.
  - The `IMPERSONATION_SECRET` env var is no longer used (remove it from Vercel in Batch 2).
- [x] 🧰 **Permission test suite** (`supabase/tests/permissions.sql`), with 39 checks plus 2 real-data checks.
  - It builds throwaway groups, stores, users and deals.
  - It simulates every role, plus canceled stores, disabled groups and disabled users.
  - Everything rolls back.
  - Re-run it after every security change.
- [x] 🔒 **Canceled or deactivated groups and stores lose access immediately.** `accessible_store_ids()` requires an active store, `billing_status` ≠ canceled, an active group, and a status other than rejected or disabled. "pending" is kept, because Jim Butler shows as pending.
- [x] 🔒 **View Only users can't edit Black Book values** (policy → `can_mutate_store`).
- [x] 🔒 **Acquire buyer list.** Only group admins can manage it, plus platform staff through their own policy.
- [x] 🔒 **Records can't link to another store's data.** Triggers check a deal's department and F&I manager and the deal's salespeople. `toggleAcquireBuyer` is scoped to the group. (Deals have no acquisition-source foreign key.)
- [x] 🔒 **Store access grants stay inside the user's own group** (trigger). The join-request approval order was changed so the group is set before access is granted.
- [x] 🔒 **Vehicle catalog.** `ensure_vehicle_model` now requires an active group or store admin, or platform staff, and blocks View Only users. (Changed from "platform staff only", which would have broken deal entry.)
- [x] 🔒 **Deal "created by" can't be faked.** A trigger sets `entered_by` from the session, and `log_deal_created` prefers `auth.uid()`.
- [x] 🔒 **`dealer_group_requests`.** It was already closed to API users (no policies, so only the server can write). Verified by test W12.
- [x] 🔒 **Inactive users are refused by actions.** Profile lookups in the app actions, Profit Center, Trades, Acquire-buyer and department actions now require `status = 'active'`. RLS also requires it.
- [x] 🔒 **Google Analytics on marketing pages only** (`/`, `/20-group-offer`, `/demo`). The hard-coded ID is removed, and the URL sent to Google has its query string stripped.
- [x] 🔒 **Generic error messages.**
  - Login, magic link, sign-up and set-password no longer reveal whether an account exists or show database errors.
  - Magic links never create users (`shouldCreateUser: false`).
- [x] 🔒 **Exported CSVs are safe from formula injection** (Inventory tab export).
- [x] 🔒 **Database hygiene:**
  - `search_path` set on `list_price_enforced_from`;
  - unused `current_group_id()` dropped;
  - unused `pg_graphql` dropped;
  - default `EXECUTE` revoked from PUBLIC and anon.
- [x] 🔒 **Future tables get no default access for `authenticated`.** New migrations must grant explicitly.
- [x] 🔒 **Profiles: `user_id` NOT NULL, with a CHECK that `user_id = id`,** so the legacy `OR id = auth.uid()` matching is now exactly equivalent. Rewriting every helper isn't needed.
- [x] 🚀 **Went live 2026-11-30.**
  - Migration `20261130175428` applied. The permission suite passes 42/42 on the live rules, including real-user checks.
  - Deployed `dpl_3oXVUVPxqKL3qW82D6q6MLjvDU3D`.
  - Verified on www.dealeracq.com: generic auth errors; analytics only on marketing pages; all pages load.
  - Security advisor: GraphQL, `search_path` and `current_group_id` warnings gone. Remaining items are by design (server-only tables, helper functions that only reveal the caller's own access) or Batch 2 (leaked-password protection).

### Batch 2: settings Dylan switches on (✅ done 2026-11-30, except the last item)
- [x] 🔒 **Leaked-password protection on** (HaveIBeenPwned). The advisor warning is gone. Also set: minimum password length 8 (matches the app), and "letters and digits" required for new passwords.
- [x] 🔒 **Email confirmation on.** Auto-confirm is now off (verified via the public auth settings). All 28 existing users were already confirmed. "Secure password change" and "Require current password" stay off until Batch 3 handles them in the app.
- [x] 🔒 **`IMPERSONATION_SECRET` deleted from Vercel.**
- [x] 🔒 **Master key rotated and hidden.**
  - A new Supabase secret key (`vercel_production_nov_2026`) is stored in Vercel as a **Secret** (Production + Preview), and the readable-secret flag is gone.
  - Production redeployed (`dpl_E4nrGKd2MJfE6koCmuFGyo1VUho3`), and Admin → Users confirmed working.
  - Local `.env.local` updated and verified.
  - Old key deleted in Supabase.
  - **Next rotation:** create a new key in Supabase → replace it in Vercel → redeploy → update `.env.local` → delete the old key.
- [x] 🔒 Confirm with Dylan: `kinseybailey13@gmail.com` (View Only, Jim Butler) is a known person. Dylan said delete (11/30): login, profile, Centralia access and her join request were removed. She had entered no data.

### Batch 3: bigger features (✅ LIVE on dealeracq.com since 2026-11-30, `dpl_6MxtQjHUuHBcfoAJ2k13kNGmqaRv`)
- [x] 🔒 **Verify email ownership on sign-up.**
  - Sign-up uses `generateLink(signup)`, so the user is created unconfirmed, and our own Resend email links to `/verify-email`.
  - The token is only checked when the "Confirm my email" button is clicked (a POST to `/api/auth/verify-email`), so email scanners can't use it up. The session isn't kept.
  - Approval (`activateAutoGroup`, `approveJoinExistingRequest`) is refused until the email is confirmed. That check runs before anything changes, and the force-confirm is removed.
  - Admin → Requests shows "Email confirmed / not confirmed" and a **Resend confirmation email** button.
- [x] 🔒 **Admin invites of an existing unconfirmed account:** `secureUnverifiedAccount()` replaces the stranger-set password with a random one before inviting.
- [x] 🔒 **Rate limits (`lib/rate-limit.ts`).** They use Upstash via REST when `UPSTASH_REDIS_REST_*` or `KV_REST_API_*` env vars exist, and fall back to in-memory otherwise.
  - Login: 20/min per IP, and **5 wrong passwords per account per 15 min**.
  - MFA: 10/min per IP, and **5 wrong codes per account per 15 min**.
  - Magic link: 5/min per IP and 3 per email per 15 min (silent).
  - Sign-up: 5/hour per IP and 3 per email.
  - Set-password: 10/min per IP and 5 per email per 15 min.
  - Verify-email: 10/min per IP.
  - The client IP comes from `x-vercel-forwarded-for`.
- [x] 🧰 **Upstash for Redis added** (`dealeracq-ratelimit`, free, us-east-1). The `KV_REST_API_*` variables are Sensitive (Production + Preview). Verified live: a test account's failure count of 5 shows in the Upstash Data Browser.
- [x] 🔒 **Changing a password needs the emailed link or a sign-in within the last 10 minutes.** The unused `setPasswordForSessionUser` server action is deleted.
- [x] 🔒 **Content Security Policy** (production only):
  - scripts from self plus Google Tag Manager; connections to self plus Google Analytics; no frames, no plugins, no outside form posts; `frame-ancestors 'none'`.
  - HSTS is 2 years with `includeSubDomains; preload`, plus a Cross-Origin-Opener-Policy.
  - Optional later: submit dealeracq.com at hstspreload.org. It's hard to undo, so only do it if every subdomain is HTTPS.
- [x] 🧰 **Tested.**
  - The preview click-through by Dylan was fine.
  - Live checks: headers sent, pages load, and the 6th wrong password is blocked.
  - A live test sign-up was created unconfirmed, then confirmed via the email link 26s later, with no access until approval. The test request, profile and account were then deleted.
- [ ] 💡 **Optional lockout upgrade** (offered 11/30, not chosen for now):
  - escalate after repeated lockouts (for example, 3 in 24h means locked for the day);
  - email the account owner when their account gets locked, with a reset link.
  - Decided against forcing a password reset after 5 failures, because it would let anyone trigger resets for a known email.

### Found along the way
- [x] 🔒 **Dealer group status is invisible and wrong for directly created groups.** Jim Butler was set to active 11/30 (live). Batch 1 adds: Create Auto Group makes groups active; a status badge on the group list and group page; and an **Access: Active/Disabled** control on the group page (`setAutoGroupAccess`). Bommarito stays pending until onboarding is done. Freak Auto is a test group.
  - `dealer_groups.status` defaults to `pending`. Only the sign-up activation wizard sets it to `active`.
  - Groups created in Admin with "Create Auto Group" (Jim Butler, Freak, Bommarito) stay `pending` forever.
  - The admin console never shows the status.
  - Fix: set Jim Butler to active; make "Create Auto Group" create groups as active; show the group status on the admin group page, with an Active/Disabled control so "disabled groups lose access" can actually be used.
- [ ] 🚗 **Vehicle make/model catalog completeness.**
  - Today: 37 makes and 310 models. Hummer is missing, and roughly 30 inventory models may be missing (some are only naming variants like "F-250SD").
  - Plan:
    1. Measure exactly, by running the app's own matching logic over every deal and inventory unit.
    2. Fill from NHTSA's free vPIC make/model list (the same source as the VIN decoder) for recent model years, limited to cars, trucks, SUVs and vans.
    3. Add an admin screen to add, merge or hide makes and models.
    4. Re-check monthly against new uploads.
- [ ] 🚗 **"Site SRP" is never filled on vAuto uploads** (0% on both 11/28 and 11/30, before and after the library upgrade). The parser likely doesn't recognize the column name in Jim Butler's export. Check it against a real file.
- [ ] 🧰 **Confirm Resend actually sends.** `RESEND_API_KEY` and `EMAIL_FROM` are set in Vercel. Send one test invite, then tick the Phase 3 Resend item.
  - Evidence so far (12/01): Kinsey received invite emails on 11/30, which only Resend sends. Domain DNS checked: Resend DKIM key and bounce MX are in place, DMARC is `p=quarantine`.
  - [ ] 🧹 **Low priority: `send.dealeracq.com` has two SPF records** (`include:amazonses.com` from Resend and `include:dc-fd741b8612._spfm...` added by GoDaddy). Two SPF records make SPF fail for that name. The `dc-…_spfm` one is GoDaddy's Domain Connect copy of the same rule (it resolves to `include:amazonses.com`). GoDaddy refused to delete it 3 times on 12/01 (locked). Mail passes DMARC through DKIM, so leave it; ask GoDaddy support to remove it during the LLC move. **Never delete the plain `amazonses.com` record:** Resend checks for it.
- [x] 🔒 **Invite links died after a rejected password (found 11/30, Kinsey Bailey's company-email invite).** ✅ LIVE on dealeracq.com since 2026-11-30 (`dpl_9Bg9MoPCmnXTHCQ2Bhxvhx8yZCZF`, commit `cabba112`). Smoke-tested: pages and security headers OK; a fake sign-in token gets the friendly "expired" message; a magic-link request for an unknown email replies OK and creates no account.
  - What happened: set-password redeemed the one-time link *before* saving the password. Supabase blocked her password as a known-leaked one, the link was already spent, and every retry said "This link has expired or is invalid."
  - Fix: a rejected password keeps her signed in for 10 minutes so she can pick another; a retry with the spent link falls back to that fresh session (`lib/auth/fresh-sign-in.ts`). Plain-English password errors (`lib/auth/password-errors.ts`), and the password rules are shown before typing.
  - Also: magic links now come from our own email and land on `/sign-in-link` with a "Sign in" button (POST), like `/verify-email`. Supabase's built-in magic-link email pointed straight at its GET `/verify`, which a Microsoft link scanner opened 30 seconds after she requested one, likely burning it. The magic-link route only emails existing, non-disabled profiles, because `generateLink("magiclink")` would create a new user for an unknown address.
  - Note: requesting a magic link replaces any pending invite/reset link for that person (Supabase keeps one link per user).
- [x] 🧰 **Still to confirm with real emails:** ~~resend Kinsey's invite and confirm she gets in~~ ✅ confirmed 12/1: her new invite worked, profile is `active`, email confirmed, first sign-in 11/30. ✅ Magic link tested end to end on www.dealeracq.com 12/1 (Dylan): email arrived, Sign in button worked, landed in the app; no extra accounts created.

---

## Phase 3: Trust & operations (needed for the data agreement)

- [ ] 🧰 **Backups and a test restore** (Batch B, decided 12/01). Dylan chose to keep the free daily backups for now (Pro plan: one per day, kept 7 days, so up to a day of work could be lost) and **defer point-in-time recovery** (~$100/month + ~$5 for the Small server it needs; rewind to any minute, about 2 minutes of loss at worst). Revisit when the first dealer signs the data agreement.
  - [x] **Test restore: PASSED 12/01.** Restored the 01 Dec 10:07 UTC daily backup into a temporary project (`restore-test-delete-me`, ~$0.02/hour). Compared with production: schema fingerprint identical on all 13 kinds; every table's row count equal once rows added after the backup time are subtracted (e.g. deals 7,404 now − 4 since = 7,400 restored); 28 login accounts and 2 MFA factors present. Restore took a few minutes. Afterwards Dylan deletes the temporary project (it holds a full copy of dealer data).
- [ ] 🧰 **Error alerts (Sentry)** (Batch B, 12/01). Code is done and switched **off** until `NEXT_PUBLIC_SENTRY_DSN` is set in Vercel:
  - Browser, server and edge errors are reported (`instrumentation.ts`, `instrumentation-client.ts`, `app/error.tsx`, `app/global-error.tsx`). Browser reports go through our own `/monitoring` route, so the CSP needed no new domain.
  - Privacy: Sentry 11 collects cookies, headers, request bodies, URL query strings and server variable values **by default**. All are switched off (`dataCollection` in `lib/sentry/scrub.ts`), and `scrubEvent()` also strips users, IP inference, console breadcrumbs and every URL query string (sign-in tokens live there). 5 tests in `lib/sentry/scrub.test.ts`. Checked in a production build: a report carried no token, customer text, cookie or IP, and normal page loads send nothing. Errors only: no performance tracing, no session replay.
  - Cost: about 36 kB more JavaScript on first page load (124 kB vs 87.6 kB shared).
  - [ ] Dylan: create a free Sentry account and a Next.js project, turn on *Prevent Storing of IP Addresses* (Project Settings → Security & Privacy), and send the DSN. Then add it to Vercel (Production) and redeploy, and send one test error to confirm the alert email arrives.
  - [ ] Optional later: `SENTRY_AUTH_TOKEN` / `SENTRY_ORG` / `SENTRY_PROJECT` in Vercel for readable stack traces (source maps).
- [ ] 🧰 **A staging copy of the app** with its own database and fake data. Changes get tested there first. *Unblocked by Batch C:* a new Supabase project can now be built from `supabase/migrations/`. Still needed: a reference-data seed (vehicle makes/models catalog) and fake dealer data, since the baseline is schema only; and a check that the `ensure_rls` event trigger can be created there.
- [x] 🧰 **Project files match the live database.** Export the live schema into the repo, and from then on make every database change through tracked migration files only. Batch C, 11/30 (**live and verified**: deploy READY, first GitHub check with the DB tests passed, site smoke-tested):
  - `supabase/migrations/20261130175428_baseline_production_schema.sql`: the complete production schema (38 tables, 13 types, 28 functions, 12 triggers, 48 indexes, 90 row-level security policies, grants, default privileges, the `ensure_rls` event trigger, comments). Exported read-only from the live catalog.
  - **Verified identical to production:** `supabase/tests/schema-fingerprint.sql` gives matching checksums for all 13 object kinds on production and on a scratch database built from the repo (`npm run db:verify`). The production fingerprint is recorded in `supabase/schema-fingerprint.json`.
  - **Checked on every change:** `npm test` (and GitHub Checks) rebuilds the DB from the migration files, fails on any drift, and confirms row-level security still isolates dealer groups. A deliberate drift probe was caught.
  - The 83 old migration files and the stale V1 `schema.sql` moved to `supabase/migrations_archive/` (history only).
  - Production was not changed. Its migration history table still lists the 78 old versions; that's fine, since we apply with `apply_migration`, not `supabase db push`.
  - New step in the shipping workflow (CLAUDE.md): after each migration, update the recorded fingerprint.
- [x] 🔒 **Tighten table rights for signed-in users** (found in Batch C; **applied to production 2026-11-30**, migration `20261130230220_tighten_authenticated_table_rights.sql`). `authenticated` held TRUNCATE, TRIGGER, REFERENCES and MAINTAIN on all 38 tables, and the default for future tables gave the same four. TRUNCATE skips row-level security. The app never used them and the API couldn't issue them, so it wasn't exploitable. Now revoked on every table and in the defaults. Permission suite: new check W16 guards it, 40/40 PASS before and after applying; security advisor shows nothing new; schema fingerprint updated and `npm run db:verify` MATCH on all 13 kinds.
- [ ] 🧹 **Dead fallback branch in `commit_deal_import_batch`** (found in Batch C). It has a second INSERT for databases without `deals.trade_status`, which can't happen anymore, and that branch's column list doesn't line up (it lists `color` but never supplies it). Remove the branch. Harmless until then, because it never runs.
- [ ] 🧹 **`supabase/demo_seed.sql` was written for the V1 schema** and hasn't been checked against the baseline. Check it or replace it as part of the staging copy.
- **Batch B (backups, error alerts, email) is live and verified, 12/01.** Deploy `5623aab2` READY, GitHub check passed, pages, security headers and browser console clean. The first Batch B deploy (`e0980379`) failed on Vercel only (Sentry wrote an untyped `app/sentry-tunnel/route.js`); fixed by adding `route.ts`, and the previous version kept serving meanwhile. Sentry stays off until the LLC is set up and the account is created under it.
- **Batch A (ESLint, tests, GitHub checks) is live and verified, 11/30.** The Vercel production deploy is READY; the first GitHub "Checks" run passed all four steps (type check, lint, tests, build); live pages and security headers are OK.
- [x] 🧰 **Automated tests** for the core math (gross, pace, roll-ups, imports, Profit Center). Batch A, 11/30: Vitest, 66 tests in `lib/**/*.test.ts`, run with `npm test`.
  - Covers: pace and working days (6 PM Central cutoff, overrides, past/future months); Profit Center totals, averages, lost gross, trade hold, price bands, finance books, filters; Acquire gross, all-in cost, 10% commission, redaction; vAuto CSV import and inventory math; deal-import CSV parse/validate; department roll-ups; truck class.
  - The three old hand-run `verify-*.ts` scripts were turned into tests.
- [x] 🧰 **Automatic checks on every change** (GitHub Actions: type check, lint, tests, build). `.github/workflows/checks.yml` runs on every push and pull request, with placeholder env values (never real secrets, never the production DB).
- [x] 🧰 **Set up ESLint** (it has never been configured). `.eslintrc.json` uses `next/core-web-vitals`: 0 errors, 11 warnings. `next build` now also runs lint, so a lint *error* blocks a deploy.
- [ ] 🚗 **Clean up the 11 React hook warnings** from ESLint (`react-hooks/exhaustive-deps` in Calendar, Cohort, Compare and the demo pages). These can occasionally show a stale number until the next refresh. Each fix changes page behavior slightly, so test each page.
- [x] 🚗 **Profit Center price bands drop sale prices with cents in the gaps** (found by the new tests). For example, $5,000.50 falls between the "$0–$5,000" and "$5,001–$10,000" bands and shows as "(No sale price)". Fixed 12/1 on `fix/price-band-cents`: each band now runs up to the next band's start; whole-dollar prices are unchanged (tested for every dollar $0–$120,000), plus 8 cents cases. Preventive: production had 241 deals with cents but none in a gap, and no inventory prices with cents.
- [ ] 🧰 **Set up Resend for activation emails:**
  - Create a Resend account and verify a sending domain.
  - Add `RESEND_API_KEY` and `EMAIL_FROM` (e.g. `DealerACQ <onboarding@dealeracq.com>`) to Vercel (Production + Preview) and `.env.local`.
  - The code is already wired: [`lib/email/resend.ts`](lib/email/resend.ts) sends on **Activate Auto Group** ([`app/admin/provision-actions.ts`](app/admin/provision-actions.ts)).
  - Verify: activate a test request, and the inbox gets the activation email with a `/login` link.
- [ ] 🔒 **Access log dealers can see:** who viewed or exported their data, and when.
- [ ] 🔒 **Log of DealerACQ admin access and changes** (promised in the draft data addendum, Section 3 item 5). **Decided 12/17: keep it and build it before the first dealer signs** (Dylan chose not to wait on the attorney; Vince is only asked to check the wording).
  - **Built 12/17. Database part applied to production 12/17 (migration `20261218041950`, Dylan OK'd); permission suite 66/66 PASS, schema MATCH. **App side live 12/17 (deploy READY; www.dealeracq.com pages, headers and login redirect checked). Still to confirm: a signed-in staff visit shows up with the right name.** New permanent, append-only table `admin_activity_log`, viewable at Admin > Activity log. It records: every change to groups, stores, users, store access and sign-up requests (old → new values, by anyone); every change to dealer data made by staff, the admin panel or directly in the database (one entry per change, with a row count; dealers' own edits are not logged); staff opening a dealer group's data in the app or on the admin group and user screens (repeat views within 30 minutes count once); and password resets, invites and sign-up confirmation emails sent. Nobody can edit or delete entries, and only the server can read it. Tested in a rollback on the live DB.
  - [ ] Later: direct database *reads* (the Supabase dashboard, SQL, Claude) are not captured. Options: Supabase's pgaudit extension, or Supabase's own platform audit logs. The old unused `audit_logs` table (0 rows) can be dropped in a cleanup migration.
- [ ] 📄 **Written security program, reviewed once a year** (promised in the draft data addendum, Section 3 item 8). **Decided 12/17: write it before the first signature**, and put a yearly review on the calendar. The written security summary below can be drawn from it.
- [ ] 📄 **Confirm Upstash, Resend and Sentry run in US regions** (the draft data addendum now says every subprocessor is in the US). Checked 12/17: Supabase is us-east-2 (Ohio) and Vercel functions run in iad1 (Washington, D.C.). The other three need a look in each dashboard.
- [ ] 🔒 **Replace "Customer Last Name" with "Deal #"** (decided 12/8; **now optional**). *Attorney, 12/8:* DealerACQ is a data processor (like HubSpot or Salesforce), not a controller, so storing last names is OK with a privacy policy and data processing agreement in place; he didn't think the switch is important. Still worth considering for the Jim Butler handbook and pay plan (customer data stays in the DMS/CRM), which he didn't cover. Ask for the dealer's DMS deal number, with a hint: "Use your DMS deal number. Don't enter customer names." This cuts the customer data DealerACQ holds. The field is required today and also feeds deals search, the duplicate-deal warnings and the "saved" message; switch all three to the deal number. Also covers the CSV bulk import (`lib/deal-import/csv-schema.ts`), the demo seed and the Sentry scrub test.
  - Agreements: add a line to the MSA/data addendum that the dealer won't enter customer personal information (names, phone numbers, addresses, SSNs and the like).
  - Jim Butler's existing deals already hold last names: decide with Dylan whether to keep or erase them. Erasing is permanent, so only with his OK.
  - Relabeling alone doesn't change the legal duty (what's stored is what counts), so the agreement line and the hint are the real protection.
- [ ] 📄 **Written security summary for dealers:**
  - where data is stored, and encryption;
  - who at DealerACQ can see it;
  - backups, and how long data is kept;
  - deletion on cancellation;
  - breach notification.
- [ ] 📄 **Customer data agreement** (lawyer-reviewed) covering:
  - the dealer owns their data;
  - use limited to providing the service;
  - **decision on anonymized, combined data for benchmarks and Acquire**; *decided 12/7: left out of the agreements for now (see Cross-dealer benchmarks);*
  - export and deletion on cancellation;
  - breach notice timeline;
  - list of outside processors (Supabase, Vercel, Resend, Google);
  - confidentiality, liability, and term.
- [ ] 📄 **Terms of service and privacy policy** on the website.
- [ ] 📄 **Signed agreements in the admin console** (added 12/8). DocuSign stays the place documents get *signed*, but keep DealerACQ's own copy too: DocuSign access ends if its plan lapses, and contracts must outlive any one vendor (keep them at least as long as the customer relationship plus the attorney's recommended retention period).
  - Per dealer group: a list of its signed documents (Subscription Agreement, Order Form, Data Addendum, Acquire Buying Agreement), each with the version, signed date, who signed for the dealer, the DocuSign envelope ID, and the signed PDF uploaded to a private storage bucket.
  - Show the current Order Form's prices next to the group's billing settings, so the app price and QuickBooks invoices can be checked against what was signed.
  - Platform staff only (owner_admin / platform_admin, MFA required). Dealers don't see this page. Uploads: PDF only, size-limited, never public links.
  - Related: a record of each user's click-to-accept of the Terms of Use and Privacy Policy (which version, when). Build it if the attorney confirms users accept by clicking (meeting 12/8). **Confirmed 12/8: build it.** Dealers DocuSign the Master Subscription Agreement (and Order Form); every user click-accepts the Terms of Use and Privacy Policy at first login.
- [ ] 🧰 **Click-to-accept at first login** (attorney, 12/8). Every user must tick "I agree to the Terms of Use and Privacy Policy" before using the app the first time, and again when a new version matters. Store who accepted, which version and when (the record above).
- [ ] 📄 **Authorized-user form** (attorney drafting, 12/8): signed with the MSA, it names the dealer's signer and the store admins who add and remove users and are responsible for them. Match the app's roles to it.
- [ ] 🧰 **Cancellation and data export** (decided 12/8). Access ends the day a subscription ends. For 90 days after, the dealer can request its data by emailing support@dealeracq.com; DealerACQ sends it within 15 days as CSV/Excel. After 90 days DealerACQ may keep the data (for easy reactivation) or delete it, and must delete it within 30 days if the dealer asks in writing. Now in the MSA (Effect of ending) and the Data Addendum (Section 8).
  - Build: a way to export one group's (or store's) full data to Excel for these requests; a way to turn off a canceled group's access without deleting data (check `dealer_groups.status`, which today only cuts access at `disabled`/`rejected`); and a way to fully delete a group's data when asked (rare, permanent, Dylan's OK each time).
  - Until it's built: download each completed DocuSign PDF and save it in a DealerACQ LLC folder in Google Drive, one folder per dealer group.

---

## Product: make it work for every dealer group (not just Jim Butler)

- **Phase 0 of the demo build (`docs/demo/BUILD-PLAN.md` on the `demo` branch), 2026-12-15:** four fixes so the app works for a dealer that isn't Jim Butler. Migration `20261215182144_store_inventory_settings.sql` applied to production; permission suite 59/59 PASS (new W19a-e); security advisor shows nothing new; fingerprint updated, `npm run db:verify` MATCH on all 13 kinds.
  - [x] Inventory Command Trends charts the newest 60 days (it showed the oldest 60, so Linn's charts stopped in late October).
  - [x] Lease gets its own row in Profit Center › Department Performance and its own source-health pill.
  - [x] Sales leaderboard: one column per New department the stores actually have (was fixed "New Chevy / New CDJR"). Fleet still counts with its brand.
  - [x] Per-store Inventory Command settings (table `store_inventory_settings`, edited in Setup by DealerACQ staff only): stock target, turn, time to line, full photo count, stale-price days, purchase source name and stock prefixes. Jim Butler is seeded with today's numbers, "Dylan Purchase", DHL/DHC. The "DH Purchases" tab is now named after the source; Linn's tab now also lists its 3 DHC cars.
  - [ ] Still on the defaults: Acquire Performance overview, `cohortRecommendations` and `inventoryBridge` (build to 225 / 45-day turn), and the photo-color cell in unit tables (16). Fix with the demo's Acquire impact view (Phase 3 of the build plan).
  - [ ] The other stock-number rules in `acq-source.ts` (6-digit, CP, 4-digit) are still Jim Butler conventions.
- [x] 🚗 **Deal form: confirm any age over 365 days** (12/15). Two Centralia New CDJR deals were saved with ages of 69,601 and 5,522 days, pushing Profit Center's average turn to 479 days (Cash 1,471d, Ram 1,814d). Centralia corrected both. Now an age over a year shows a warning under the Age box and Save / Close Deal refuse until "This age is correct" is ticked; changing the age clears the tick. Checked in a local copy with database writes blocked: the warning shows and Save refuses with no write attempted.
  - [ ] The bulk CSV deal import still accepts any age; add the same check there if wanted.
- [x] 🚗 **Bommarito Audi: January–November 2026 deal history uploaded** (12/14). 1,523 closed deals, $1,730,673 front and $1,173,284 back, as one batch (`3e7307dc`). Year, make, model and trim come from the VINs. Checked after the upload: none of the 25 active users outside DealerACQ's owners could see them.
- [ ] 🚗 **Bommarito Audi: get the missing May–July 2026 back-end profit.** It's $0 on 90% of June deals, versus about 25–55% in most months, so Profit Center understates those months.
- [ ] 🚗 **Bommarito Audi: add the 51 deals with no VIN** (left out of the January–November 2026 bulk upload, 12/14). Ask the dealership for the VINs. The list to fill in is in `.tmp-backups/bommarito-audi/` (not in GitHub).
- [ ] 🚗 **Bommarito Audi: add the actual sale prices.** The sheet only had asking prices, so discount and price-range reports stay empty until these are added.
- [ ] 🚗 **Move hard-coded Jim Butler rules into per-store settings:**
  - targets (225 units, 45-day turn, $4k gross): ✅ Inventory Command targets done 12/15 (see above); $4k gross still hard-coded;
  - subprime thresholds;
  - stock-number source rules (`acq-source.ts`): ✅ purchase prefixes done 12/15; the rest still hard-coded;
  - "DH" purchase codes: ✅ done 12/15 (per-store prefixes);
  - the 10% Acquire commission;
  - write-down eligibility (`isJimButlerStore`);
  - time zone (`America/Chicago`).
- [ ] 🚗 **Rename "MidMO Inventory Command" to "Inventory Command"**, and make the `midmo.ts` palette generic. ✅ Heading renamed 12/15; the palette file is still `midmo.ts`.
- [ ] 🚗 **Finish the Data Freaks → DealerACQ rename** (package name, README, emails, `supabase/config.toml`).
- [ ] 🚗 **Rewrite the README** (it's outdated V1 notes).
- [ ] 🚗 **Dealers upload their own data:** inventory exports and deal history, with guidance and validation.
- [ ] 🚗 **Self-serve onboarding checklist:** stores → departments → salespeople → first upload → invite team.
- [ ] 🚗 **The demo runs the real app on demo data** (replacing the separate demo copy).
  - Plan: `docs/demo/BUILD-PLAN.md` on the `demo` branch. Phase 0 (generalizing fixes) live 12/15.
  - [x] **Phase 1, the demo environment, done 12/15:** demo.dealeracq.com (Vercel `dealeracq-demo`, `demo` branch) on its own Supabase project `bvqlsibpmvaqrwmjslfe`; Localhost Auto Group (Ford, Toyota, Hyundai) with the `demo@dealeracq.com` group-admin login; demo banner and production-database guard.
  - [x] **Phase 2, the simulator, done 12/15:** `lib/demo-sim` + `scripts/demo/load.ts` fill the demo database with 12 months of Localhost data (~7,200 deals, daily inventory files through the app's own import, ~170 Acquire purchases). Calibration checks hold it to the targets; the loader refuses any database but the demo one.
    - [x] Reworked 12/15 to Dylan's numbers: gross, turn and trades by source (new car trade ~$2,000/$1,700 > DealerACQ ~$1,450/$2,050, 45 days from purchase, ~50% trades > used car trade ~$1,300/$1,350 > auction ~$850/$1,600); Internal Transfer source; DealerACQ 15-20 a month per store; used volume up a little since DealerACQ; purchase cards record their trade.
  - [x] **Phase 3, Acquire impact, built 12/15 (demo first):** Acquire → Performance → Impact tab compares Pre-Owned before vs since the first DealerACQ purchase (gross and cars a month, gross per car, days, 60+ share, trades), with a monthly chart and a by-source table. Not in production yet.
  - [x] Phase 5 talk track (`docs/demo/TALK-TRACK.md` on the demo branch, 12/16). Demo purchase cards now arrive complete (6 action items, was 329).
  - [ ] Phase 4 Wholesale page: **tabled 12/16** (likely Jim Butler-only for now; design and open questions in the demo BUILD-PLAN).
  - [x] Phase 6 nightly reset (12/16): `.github/workflows/demo-reset.yml` rebuilds the demo every night at 08:00 UTC and on Actions → Demo reset → Run workflow. Secrets DEMO_SUPABASE_URL / DEMO_SUPABASE_SERVICE_ROLE_KEY added; first full run green (5 min). Requests retry dropped connections; the job tries up to 3 times.
  - [ ] Later: bring the Impact tab to production. Small: bump actions/checkout and setup-node to v5 (GitHub warns Node 20 is deprecated).
  - [x] **DealerACQ start date per store (12/16):** new `stores.acquire_start_date` (migration 20261216175116, applied to production; permission suite 60/60 PASS incl. new W20; fingerprint MATCH). Set by platform staff on the admin group screen, per store or "Set for every store". Jim Butler Linn and Centralia set to Aug 1, 2026. Dealers can read it, not change it.
  - [x] **Impact tab reworked for start dates (12/16, staff-only in production):** each store is measured from its own start date; default comparison is the same months last year (switch to "months just before"; falls back when history is under a year); stores with no date are left out and named; a "Worth fixing first" note lists purchases with no date and stores with no purchase entered in 21+ days.
  - [ ] Dylan to review the Linn and Centralia Impact numbers before any dealer sees them (rough check: Centralia up, Linn down vs last year).
  - [ ] Decide whether dealers can open the Impact tab (Acquire → Performance is staff-only in production today).
  - [ ] Jim Butler data gaps: 5 purchases with no purchase date (4 Centralia, 1 Linn); Linn has no purchases entered after Nov 18.
  - [ ] Demo: add `acquire_start_date` to the demo DB and loader when demo next merges main.
  - [x] Demo polish for recordings (12/16): 314 link and sign-up links hidden in the demo; video scripts in `docs/demo/VIDEO-SCRIPTS.md`.
  - [x] **Production too (fixed 12/16):** the live login page shows a leftover setup note ("Google sign-in and password reset can be enabled via Supabase Auth settings…"), and Acquire → Performance → Overview says "build to 225 · N short" (it compares only Acquire cars to the whole store target). Both fixed on the demo branch; bring to main with Dylan's OK.
  - [ ] Demo polish: Acquire on-lot board's default "build to 225" target; hide login page sign-up links and the 314 Logistics link in the demo; hydration warning (React #425/#422).
  - [ ] Confirm the Supabase spend cap is on (Billing → Cost Control).
  - [x] **Profit Simulator (demo only): live on demo.dealeracq.com 12/18 (bd09b340).** Checked on the demo site 12/18 with a 2-store sample (trades, pack, recon): every number matched hand math. Save as PDF still to try once on the demo site. New "Demo" menu section (demo site only; the live site answers 404). The prospect types per-store numbers (stores, cars sold a month, front/back gross today; DealerACQ cars a month and their front/back gross; optional recon per car + margin, optional trade-in %), presses Calculate impact and sees added cars and gross, DealerACQ's cost ($500 a car; software $3,000 for one store, $2,500 a store for two, $2,000 a store for 3+), net profit a month and a year, and the ROI multiple. Break-even line (DealerACQ cars a month that cover the whole cost) and a low / expected / high range, added 12/18. Reworked 12/18 (Dylan): dealer pack per car added back to gross; DealerACQ cars gross the same as the store's own (no separate DealerACQ gross boxes), with the range at 25% lower / higher on front and back; return shown per $1,000 spent. Trades split 12/18: a "Trades you retail" box; only retailed trades add a sale, gross and recon (wholesaled = $0). Buyer page boxes start empty, no example pay (Dylan: every dealer's pay plan differs). Save as PDF for the follow-up email; link to the Impact tab. Pure math in `lib/profit-simulator/math.ts` (tested); nothing saved.
  - [ ] Later (hidden for now, Dylan 12/18): a public Profit Simulator on www.dealeracq.com that prospects can try on their own.
  - [ ] **Buyer vs DealerACQ (demo only), built 12/18 on the same branch:** an in-house buyer's full yearly cost (pay, payroll taxes, benefits, 401(k), travel, tools, hiring spread over the job) vs DealerACQ's $500 purchase fee only (software left out, Dylan 12/18); cost per car, the volume above which a buyer costs less, and costs with no price tag. **Hidden 12/18** (Dylan isn't sold on it yet): out of the menu and 404; code kept (BUYER_PAGE_ON in its page.tsx). Rework before showing it again.
  - [x] **Impact tab "Total gross" column (12/18):** average total × cars sold, between Total and Days in the by-source table. Live 12/18 (a345bd45); also live on the demo site (12/18).
  - [x] **Demo seed data trade rate (pushed 12/18; shows after the next nightly reset):** lowered to ~30% (calibration 26-35%); talk track and video script updated. the demo's DealerACQ cars show a 46% trade rate on the Impact tab; Jim Butler's real rate is 24-36%. Lower it so the demo matches the simulator's 30% starting number.
  - [x] **Trade exit must be Retail or Wholesale to close a deal (live 12/18, d78a23f9):** "Unknown" removed from the dropdown; closing needs Retail or Wholesale; old closed deals unchanged; CSV uploads stay optional. On the live site and the demo site; tested on a demo deal. Note: since Q3 2026 Jim Butler records an exit on ~95% of trades and marks ~73% retail at close, but by VIN only ~55% actually retail; the earlier "82% unknown" was old blank history uploads.
  - [ ] **Jim Butler trade numbers (checked 12/18, read-only):** DealerACQ cars (Pre-Owned, Linn + Centralia) came with a trade 30% of the time overall (134 of 443 since Jan 2025: 36% in 2025, 31% Jan-Jul 2026, 24% Aug-Dec 2026), vs about 33-36% for other used cars. Trades taken Aug-Oct 2026 with a VIN (660): 44% retailed so far, 19% still in stock, 37% gone without a retail sale (wholesaled or moved to another store); of the settled ones, 55% retailed. So roughly 30% x 55% = about 15% of DealerACQ cars add a retail trade at Jim Butler. Data gaps: trade VINs only from Aug 2026; trade exit strategy is "unknown" on 82% of trades; trades have no stock numbers. The simulator now starts at 30% with a trade and 55% retailed (Dylan 12/18), editable per demo. Low/High keep the pack fixed (Dylan 12/18). The demo data assumes about 50% of DealerACQ cars bring a trade, higher than Jim Butler; consider lowering it.
  - [x] **Software Value page (demo only), live on the demo site 12/18 (aa8059f0):** for dealers who buy with their own team: extra cars a month the software lets that team buy, gross/trades/recon on them, vs the software's cost only (no per-car fee). Same math and layout as the Profit Simulator. Checked live with a 3-store sample. (Not doing: auction vs DealerACQ cost comparison.)
- [ ] 🚗 **Remove dead code** (`ArchivedSalesSections.tsx`) and stray files (`.DS_Store`), and add `tsconfig.tsbuildinfo` to `.gitignore` (the `.gitignore` part was done in Phase 3 Batch A).

## Product: 2026 year-end write-down (Jim Butler)

- [x] 🚗 **Write Down tab runs off the dealer's final list (Linn + Centralia), ✅ LIVE 2026-12-10** (`dpl_AsZBT2gjZC7G4ndijUw6pf3BYQ4u`; migrations `20261210154520` new table + both lists loaded, `20261210162430` old tables dropped; permissions 42/42; fingerprint MATCH). (branch `feature/write-down-final-list`).
  - New table `inv_write_down_list`: stock, YMM, VIN (full, or the sheet's last 6 for Centralia), sheet age, write-down, pack. Signed-in users can only read it, and only for stores they can see; loaded by staff.
  - Status is worked out live: Available (on the upload, no live deal), Pending Sale (pending deal, on the upload), Sold (delivered/closed deal, or any non-dead deal with the car off the upload), Missing (off the upload, no deal). Dead deals don't count; the newest non-dead deal wins; matched by stock number only.
  - "Check deal" flag: closed deal in the registry but the car is still on the upload (3+ days after the sale).
  - Columns: Status, Age (upload age, or the deal's age once sold), Stock, VIN, YMM, Write Down, Pack, New P/L (front + back), Total P/L (New P/L + pack − write-down).
  - Removes the old auto-built list (60+ days by 12/31, cost − Black Book), its daily sync on upload, and the manual Black Book entry.
  - Went live in this order: new table, load both lists (236 cars; totals match the sheets), push + deploy, then dropped `inv_write_down_cohort` and `inv_write_down_bb_manual` (597 old rows for Linn, Centralia and Kia).
  - Verified: a real Centralia View Only account reads exactly Centralia's 127 cars and none of Linn's.
- [x] 🚗 **Dylan looked over the live Write Down tab for Linn and Centralia: looks good (12/10).**
- [x] 🚗 **Write Down tab: Wholesale status, ✅ LIVE 2026-12-10** (`dpl_2sTAfiNoKNGEcABRxTjq3HNkJiuX`). A list car with no live deal that the daily upload marks wholesale shows as Wholesale instead of Available; a pending, delivered or closed deal still wins. Day one: Linn 5, Centralia 15.
- [ ] 🚗 **Next year's list needs a loader:** this year's lists were loaded straight into the database by Claude. Consider a staff upload button for the sheet.
- [ ] 🚗 Fix the registry deals the tab flags on day one: Linn DHL1017 and Centralia 377521A (closed deal, car still on inventory).
- [ ] 🚗 Kia has no final list yet. Its tab will say "no list loaded" until one is provided.

## Product: automate the data (vAuto + AutoMate first)

- [ ] 🚗 **Step 1: email-in uploads.** Each store gets a private address, and vAuto's scheduled report emails go there and are imported automatically.
- [ ] 🚗 **Step 2: apply to the vAuto (Cox Automotive) partner program.**
- [ ] 🚗 **Step 2: apply to the AutoMate DMS partner/API program.**
  - Partner programs come with their own contracts (fees, data-use limits, security reviews), and each dealer usually signs an authorization letting the vendor share its data with DealerACQ. Asked the attorney 12/8 what to watch for. Also asked whether a dealer's vAuto license allows uploading vAuto's market data to DealerACQ today.
  - Integration findings, 12/14: vAuto has a formal program (vAuto Integration Terms, 1-8-2025): one-time enrollment fee, yearly fee per module and monthly fee per dealer (amounts not published), vAuto certification, each dealer's explicit permission, a right to audit our security, and vAuto can end it on 90 days' notice or if DealerACQ is sold. AutoMate's program is Open/Mate (owned by Solera/DealerSocket); vendors apply by email and no price is published.
- [ ] 📄 **Attorney: read the vAuto customer terms against what we do today** (found 12/14; **before paying for or building any vAuto connection, and before email-in uploads**). Cox Master Subscription Terms section 4: dealers may use the export button only for their own ordinary business, and may not scrape, share logins, or use vAuto to develop or promote a competing product. The vAuto additional terms limit "Product Data" (market values, pricing, reports) to vAuto's own screens. Questions: are the current uploads allowed, and does Cox see DealerACQ as a competitor?
- [ ] 📄 **Dealer data-access authorization form:** one form per dealership, signed by someone with authority, naming each system, the data, the stores, read-only use and how to cancel. Attach it to the MSA.
- [ ] 🚗 **Evaluate a DMS data aggregator** (e.g. Authenticom) to cover CDK, Reynolds, Dealertrack and others through one connection.
  - Reynolds findings, 12/14 (Bommarito uses Reynolds): DealerVault (Authenticom) is free for dealers, with custom pricing for vendors. For Reynolds, a vendor guide says it reads only the finance side and the dealer must push the data at least weekly. Get a quote and a sample file first.
- [ ] 🚗 **Reynolds report import:** a dealership uploads its Reynolds Dynamic Reporting export and DealerACQ matches it to deals by stock number and VIN. Build it once Bommarito's June 2026 test file shows which fields are right.
- [ ] 🚗 **Reynolds Certified Interface (the official direct connection):** look at it once several Reynolds stores are paying. Unofficial reports put certification in the tens of thousands of dollars, plus monthly fees per store.
- [ ] 🚗 **Deals come in from the DMS automatically.** The sales log becomes "review and add context".

## Product: Acquire (software for dealer buyers + DealerACQ's own buying team)

- [ ] 🚗 **Buyers as real users:** DealerACQ buyers and dealer in-house buyers, each seeing their assigned cars.
- [ ] 🚗 **Commission rate per group or per buyer** (replacing the hard-coded 10%).
- [ ] 🚗 **Two modes:**
  - dealer-run (the dealer's own team uses the pipeline);
  - DealerACQ-run (our team buys, the dealer approves and watches).
- [x] 🚗 **A "buy list" per store,** generated from Profit Center and Sold vs. Stock ("cars to buy this week").
  - [x] Built as the **Buy Sheet** (Acquire › Buy Sheet) on branch `feature/buy-sheet`, 12/12. Cars that score well and are short, next to cars to sell down, with sister-store matches. Profit Center's score by make, model and year band; need allows for days out of stock; stores with an upload over 7 days old get no list.
  - [x] Each store can save its own score weights, score line (70) and days of supply (45). Until it does, it follows the group default. Profit Center and Performance use the same settings when one store is shown.
  - [x] Practice run of `store_score_settings` on the live database passed and was rolled back (12/12).
  - [x] `store_score_settings` applied to production 12/12 (`20261212183341`). Schema fingerprint matches, 49/49 permission checks passed, security advisor has nothing new.
  - [x] Same Score settings panel on Profit Center › Buy-Box (one store at a time). Saving on either page changes both.
  - [x] Saved and reset Linn's settings in the app 12/12: both pages pick it up, other stores unchanged, nothing left behind.
  - [x] ✅ LIVE 2026-12-12 (`cf8eda8b`, `dpl_Ex1PwvbF9VJMQcEPGPkA3kD2xgYg`). Deployment READY; signed-out visitors are sent to the login page.
  - [x] Dylan confirmed the live Buy Sheet while signed in (12/12).
  - [ ] Kia needs a current inventory upload (last one 11/13). Fenton, Maserati and Outlet have none, so they show no list yet.
  - [ ] Later ideas: Monday email, assign a car to a buyer, a scorecard of how Buy Sheet cars performed.
  - [x] Checked 12/16: Centralia's 2025 TrailBlazer CP2708 is on the upload but marked Wholesale in vAuto (since 11/18), so the Buy Sheet leaves it out of stock on purpose. Dylan: keep that rule.
  - [x] 🚗 **Buy Sheet sweet spots** (live 12/16, deploy dpl_GYEQxF1xzzTz1C5SmLMMDNAnvpkt; smoke-tested on www: sweet spots, See deals into Profit Center with the Miles filter, Use all stores' sales):
    - Lines are by age (0–2, 3–5, 6–9, 10+ years old, moving forward each year), cut again at each model's redesign (`lib/buy-sheet/generations.ts`).
    - Inside a line, each exact model year + mileage band (under 15k, 15–36k, 36–60k, 60–90k, 90–120k, 120k+) with 2+ sales is scored on its own sales, widened to nearby miles and up to 2 years either side (never past a redesign) until it has 8. The best one is the sweet spot and is what the line is scored and recommended on.
    - Each line lists its best pockets with **See deals** links into Profit Center's cohort page, already filtered to those years and miles. The cohort page has a new Miles filter, next to Year, Trim, Finance and Acquisition.
    - Optional **Use all stores' sales** button: sweet spots learn from every store in the group; need and stock stay the store's own. Off by default.
    - [x] Redesign-year table reviewed 12/16. Fixed Super Duty (2011 was not a new body), added Expedition 2025 and Telluride 2027, and added Ranger, Bronco, Frontier, Palisade and Passport. Ram 1500 Classic, 2022 Grand Cherokee WK and 2022 Silverado 1500 LTD (old body sold beside the new one) now get their own lines.
    - [ ] Dylan spot-checks the redesign years for the models his stores sell most.
    - [x] Dylan reviewed the mockup on localhost; went live 12/16.
    - [x] Backtest live 12/16: staff-only page Buy Sheet › Backtest rebuilds the sheet on the 1st of the last 6 finished months from earlier sales only, then tracks each row's next 60 days. Result over May–Oct 2026 (Centralia + Linn): rows scored 70+ made $4,202 total gross and turned in 36 days vs $3,267 and 46 days for rows under 70. Sweet spots turned faster but made no more gross than their line's other rows; a row's gross was typically $1,191 off afterward (don't promise numbers). Cars bought at or under pay up to made $2,190 front vs $1,318 over it.
    - [x] Pitch slide of the backtest in 10-point score bands (gross and turn, no store names; scores 50+ only, per Dylan): private artifact "Buy Sheet backtest: pitch slide".
- [x] 🚗 **Buy Sheet rows, stock page, pay up to and Profit Center cleanup** (live 12/16, deploy dpl_8xgP3Vs2PV262yuUp5BUxeRztNEo; smoke-tested on www: Buy Sheet rows and totals, In stock page, staff Backtest page, 2021–2022 Sierra 2500 On Lot Now shows only the matching 2022):
  - [x] Each line splits into rows of year × miles that never overlap; every row shows Sold, In stock (+ coming), Gross, Days, Pay up to, Score and Buy or Extra, plus its top trims and sources. The line's buy is shared out among its passing rows.
  - [x] The In stock number opens a page listing those cars (stock, VIN, miles, age, cost, price, MMR, photos, VDP views).
  - [x] Pay up to = the middle cost (sale price − front gross) of the row's sales. Dylan will compare it with his real appraisals.
  - [x] Profit Center model page: On Lot Now and the scorecard's On lot column follow the year, miles, trim, store and finance filters (acquisition source isn't known for lot cars).
  - [x] Removed "What to stock / what to avoid" and the year "Sweet spot" panel; on-lot ratings only call a year or price band top or weak with enough sales.
  - [ ] Noticed 12/16: Centralia's 2025 Compass Limiteds DHC1091/1092/1093/1095 had no retail price and 0 VDP views after 39 days.
  - [ ] Noticed 12/16 on www: the dashboard logs React errors 425/422 (server and browser text differ, likely a date or time). Not from this release; looks fine to the eye.
  - [ ] Profit Center inventory load has no paging (1,000-row cap); fine at ~700 units group-wide, needs paging before a bigger group.
    - [ ] Later: save the "all stores" choice per store instead of in the link.
- [x] 🚗 **Profit Center: on-lot cars match the exact model, never a look-alike** (found 12/17 on the Chevrolet TrailBlazer page; live 12/17, deploy dpl_9c1tTiSodu3se38KqqC6vTLcnxfD; smoke-tested on www: Centralia Pre-Owned TrailBlazer page, On Lot Now shows 9 TrailBlazers and no Blazers, scorecard On lot 2). On Lot Now, the store scorecard's On lot column and the On-lot page matched inventory by "one name contains the other", so TrailBlazer pulled in Blazers. A check of every sold model against today's lot found 54 models blending in other cars, including Blazer ↔ TrailBlazer, Grand Cherokee ↔ Cherokee and Grand Cherokee L, Highlander ↔ Land Cruiser, CX-5 ↔ CX-50, Santa Fe ↔ Santa Cruz, Yukon ↔ Yukon XL, Bronco ↔ Bronco Sport, Expedition ↔ Expedition Max, Wrangler ↔ Wrangler Unlimited, and Ram ProMaster 2500 ↔ every Ram 2500 pickup.
  - [x] Now whole words only, in `lib/inventory-command/model-identity.ts`, with a list of sibling models that stay separate. Same model written differently still matches (Silverado 2500 = 2500HD, F-250 = F-250SD, RX = RX 350, 540i = 5 Series 540i). The Inventory Command Mix tab uses the same rule ("Santa Fe" and "Santa Cruz" no longer show as "Santa").
  - [x] Re-checked against production: every sold model now pulls only its own cars.
  - [x] 12/17: Niro EV is its own model (not Niro), and Wrangler Unlimited is kept apart from Wrangler in the sibling list too.
  - [x] Checked 12/17: no real store has a deal under the wrong make. All 156 mismatched deals (Chevrolet "Accord", Honda "Silverado 1500" and so on) are in the demo store Freak Chevrolet CDJR, generated on 3/8 with made-up VINs. Deleted the demo store and its group (Freak Auto Group) 12/17 at Dylan's request: 250 deals and their history, 18 salespeople, 3 departments, 5 sources, 31 calendar days, 7 price bands. Backup in `.tmp-backups/freak-demo-store/` (not in GitHub). `supabase/demo_seed.sql` would recreate it if run again.
  - [x] Also deleted 12/17 at Dylan's request: Ervin Auto Group (Ervin Store 1 and 2) and Jimmy's Auto (Main), unused sign-ups from July/August with no deals or inventory, plus their 5 departments, 2 sign-up requests and their 2 group-admin logins (Brooke Ervin, James Kvesic). Backup in `.tmp-backups/unused-groups/`. Groups left: Jim Butler (6 stores), Bommarito (1), Audi Kirkwood (1).
  - [ ] Audi Kirkwood: 5 pending deals (KP00875A, KP01062, KL272, KL246, KP01272) have no VIN, year, make or model ("Unknown", year 1900). Ask the store for the VINs.
- [ ] 🚗 **Dealers can edit their own Acquire pipeline** in dealer-run mode (today only platform staff can).
- [x] 🚗 **Source scorecard ("By Source" on Acquire › Purchases)** — ✅ LIVE 2026-12-01 (`83a316ee`, `dpl_5WPuwzYy261s4Ax831CFkspVpdFh`).
  - One row per source (Auction / Rental / Private / Outside Dealer / Wholesaler), expandable to sellers, same grouping as Performance › Sources.
  - Sold half (30/60/90/180/All, default 90 days): sold, avg front/back/total, turn, wholesale % and loss, recon vs estimate.
  - On-hand half (unsold pipeline, excludes Demo): units, $ tied up, avg age and age buckets from purchase date, % over 60, avg CTM (latest inventory upload), avg MMR water, book drift since purchase, aged water (60+), recon vs estimate, days supply.
  - Arbitration % and unwind % of cars bought in the window.
  - **Source score 0–100 (50 = the group's own average), sortable, hover for the breakdown.** 75% sales: avg total gross 35, turn 20, wholesale loss per car sold 10, arbitration + unwind 10. 25% inventory: % over 60 days 15, MMR water 10.
  - Verdict: Buy 60+, Caution 40–59, Pause under 40. Inventory alarm overrides (more than 50% of on-hand over 60 days, or avg MMR water $2,000+ worse than the group): one alarm caps Buy at Caution, two = Pause. Needs 5+ sold in the window.
  - Decided by Dylan 12/1: sales carry most of the weight; inventory only overrides when alarming. (An earlier fixed −$1,000 water limit put every source on Pause, since water vs. MMR is −$4k to −$6k across the board.)
  - Clicking a unit count or age bucket opens those cars as cards. Performance › Sources links to it. No database change.
  - [x] Dylan reviewed it locally; pushed to main 12/1.
  - [ ] Watch the score for a few weeks. Rental (clearly the best source) sits right at the Buy line (60) because it is a big share of the group average; if it flips on small changes, make the gross/turn scoring more sensitive.
  - Left out on purpose (Dylan, 12/1): trend arrow, data-coverage note, CSV export.
- [x] 🚗 **Inventory Command › Photos (was "Merchandising"): Full / Temp / No photos pills** — ✅ LIVE 2026-12-17 (`15cd5424`, `dpl_DZUj3HBHQAQtNA6HFtLJSH9tXL4Q`). No database change.
  - Green, yellow and red pills show their counts and filter the table to those cars; clicking the selected pill again (or "Clear") returns to the TTL violations list. Every column header sorts both ways. Checked locally on Centralia 12/17: 188 / 21 / 29 cars, each pill matched its count box.
- [x] 🚗 **Inventory Command › Inventory: price bands + Prime / Subprime / Wholesale pills on "Inventory health by acquisition source"** — ✅ LIVE 2026-12-02 (`0f121450`, `dpl_7L92TLh5kUvnL4nCndL8YJUWbo7v`). No database change.
  - New columns <96% (green), 96–100% (yellow), >100% (red): cars per adjusted % of market band; 96.0 and 100.0 count in the middle; cars with no % of market are left out; hover shows the band's share.
  - Pills (all three on by default, at least one stays on) choose which cars every column counts, including No Price, Stale, Avg % Mkt, In/Out 30d, Sold and Days Supply. Wholesale cars are now in this table, and the "All inventory" car list below follows the pills too (clicking a source shows all its selected cars, wholesale included); its Disposition filter reads All selected / Prime / Subprime / Wholesale and the column says "Prime" instead of "Retail". The KPI boxes stay prime + subprime (Dylan, 12/2).
  - ~~Sold uses the deal's sale disposition~~ (changed 12/2: Sold follows the deal's finance type, see below); In/Out looks up the car's latest upload on or before the move (all arrivals and 94% of exits match). Unmatched ones only count when all three pills are on.
  - [ ] **Gap (looked into 12/2):** 138 of 586 Pre-Owned deals closed in the last 90 days have no sale disposition, so Sold / Days Supply undercount when the pills are narrowed.
    - 95 are Audi Kirkwood, which has no inventory uploads and isn't on Inventory Command. Leave them alone (Dylan, 12/2).
    - The real gap is 43 (Linn 23, Centralia 20; about 1 in 10 of those stores' deals). 34 are Jim Butler Transfers sold the day they arrived (new stock number, never in the receiving store's upload); the rest were sold before their first upload.
    - Traced every one 12/2 (full VIN, last-8 VIN and stock # across every upload in the group, any date):
      - 15 are in an upload: 13 at the sending store under its old stock #, 2 (CP2776, CP2780) at Centralia the day *after* the sale. The deal was saved before that upload and is never looked up again.
      - 17 were sold before 10/12, when uploads started saving VINs; a transfer's new stock # can't be matched to the sending store.
      - 11 sold after 10/12 were never in any upload; they came from stores that don't upload (only Centralia, Linn and Kia ever have; Kia 5 times, last 11/13).
    - Possible fix (needs a migration): look the car up by VIN across the group's stores, and look again when later uploads arrive. Labels 15 of 43 now and most future transfers.
    - Finance type is not a usable stand-in: 191 of 473 prime-inventory deals in 180 days were financed subprime.
    - Dylan said build the VIN lookup (12/2). Built on `feature/vin-disposition-lookup`: migration `supabase/migrations/20261202000000_vin_disposition_lookup.sql` (file renamed to Supabase's version once applied).
      - Same-store stock # first (unchanged); else the car's VIN in any upload in the same dealer group, 90 days before to 7 days after the sale. A VIN match fills only the label, never list price or % of market.
      - After every upload, unlabeled closed deals whose stock # or VIN is in it are re-checked (only `sale_inv_disp` changes). One-time backfill on apply.
      - Forced-rollback test on production 12/2: 61 unlabeled Linn/Centralia deals → 46 (15 labeled, incl. CP2776 / CP2780); no other deal column changed; re-saving a deal and a test upload both labeled correctly.
      - [x] **Not applied; dropped for now (Dylan, 12/2).** Dylan decided sold data should follow the finance type on the deal, not the inventory bucket (a subprime-bucket car is often sold prime and vice versa; the bucket only matters for cars still on the lot). So the Inventory tab no longer needs the label. Only Pricing Discipline still uses `sale_inv_disp` (bucket vs how it sold); ~15 transfer deals stay unlabeled there. The tested migration was not committed; rebuild it from the notes above if wanted later.
  - [x] **Sold columns follow the deal's finance type (Dylan, 12/2).** Sold, Days Supply and Sold / Stock in the source-health table now count deals by `deals.finance_type`: Prime pill = prime, Subprime = subprime, new **Cash** pill = cash (Cash only affects the sold columns; Wholesale has no sold deals). Cars on the lot, In/Out 30d and the car list still follow the inventory bucket. Deals with another finance type (lease etc.) only count with every pill on. All four pills on by default, at least one stays on.
    - A source with sales in the window but no selected cars now gets its own row (0 units), e.g. "Jim Butler Transfer" at Linn, and Cash alone shows its 5 sources instead of "None". Before, sales for a source with no cars on the lot were dropped, Total included.
    - [x] Checked in the local preview 12/2 (Centralia): all pills 71 sold = Prime 23 + Subprime 34 + Cash 14, matching the database exactly; cars 188 / 47 / 60 = 295; Cash only shows 5 rows; turning pills back on restores 71.
    - [x] Push, confirm deploy, smoke-test. Live 12/2 (cb611af3, Vercel READY; home and login 200, signed-out /app redirects to login, CSP/HSTS/X-Frame headers present).
  - [ ] **Found 12/2: sold cars still in today's uploads.** 9 cars match a closed deal by VIN and have been in stock since before that sale, so they're still counted as inventory: Linn DHL1017 (sold 8/25), 118985A (9/25), 354363A (sold at Centralia as CP2789, 11/24); Centralia 377521A (9/19), 143139B (9/28), 244326A (11/3), DHC1092 (11/16), 600316B (sold at Linn as 4046, 11/13), DHC1063 (sold at Linn, 11/25). Could be unwinds, or cars not marked sold in vAuto. Dylan to check with the stores; the app could flag "sold, still in vAuto".
    - Dylan confirmed DHL1017 was an unwound deal never updated in DealerACQ (12/2); the rest likely the same, to be checked later.
    - [x] Built the flag (12/2, same branch): Inventory tab shows a red banner "N cars are sold but still in the inventory upload" with a "Show only these" filter, and a red SOLD tag next to the stock # (hover: sale date, store, deal stock #). Rule: VIN matches a closed deal at a store the user can see, the car has been in stock since before the sale, and the sale was 3+ days before the upload (uploads lag a day or two). The cars still count in the numbers. Today: Centralia 6, Linn 3.
    - [x] Checked in the local preview 12/2: Centralia banner "6 cars" with the 6 expected SOLD tags and hover text (incl. "at Jim Butler Linn as 4046"); Linn "3 cars" (DHL1017, 118985A, 354363A); "Show only these" lists 3 of 253. Cars sold 12/1 and 12/2 correctly not flagged (3-day grace).
  - [x] "All inventory" Adj % Mkt colors now match the band columns (<96 green, 96–100 yellow, >100 red) (Dylan, 12/2).
  - [x] Checked in the local preview 12/2: pills, bands, hover text, Dylan Purchase click (24 prime / 26 subprime / 2 wholesale), Wholesale-only and Subprime-only views, last pill can't be switched off, All stores; no console or server errors.
  - [x] Dylan reviewed it locally; pushed to main 12/2. Deploy READY; live site pages and security headers checked.
  - [ ] Dylan glances at the live Inventory tab (Claude cannot sign in to the live site).

## Product: Brake Plus (Jim Butler Linn and Centralia only)

- [ ] 🚗 **Brake Plus tracking** (branch `feature/brake-plus`, **live 12/14**).
  - **Dylan's rules (12/14):** pay weeks run Thursday to Wednesday, and the first is 12/14 to 12/16. A car is payable in the week its deal is closed. $50 a car; $100 for December 2026 and January 2027. All departments count equally. Each store sees only its own board, View Only included. The office tracks what has been paid outside the app.
  - [x] Yes / No on New Deal and Update Deal, with no default. A deal can be **saved** without an answer, but not **closed** (checked in the app and in the database). Changed 12/14: this covers every open deal, whenever the car was sold. Only a deal that first closed before 12/14 can be reopened and closed without an answer.
  - [x] Brake Plus commission split, separate from the deal split.
  - [x] Closed Date on every store's deals, stamped by the database. Reopening and re-closing keeps the first date (123 deals have been re-closed). It starts over if the deal is lost, or if Brake Plus is added after the first close.
  - [x] **Never paid twice:** `deals.brake_plus_closed_on` permanently records the day the commission first became payable. Any later close with Brake Plus goes back to that pay week, even if the deal was lost and came back or the answer was switched to No and back to Yes.
  - [x] Brake Plus page: daily board, percent sold, commission, weekly history, custom dates, cars behind each number, Excel download for payroll.
  - [x] Tested: 35 new automated tests, 54 permission checks on the scratch database, and a trial run on the live database that saved nothing.
  - [x] Dylan confirmed 12/14: the $100 rate follows the **closed** date (a car sold 1/30 and closed 2/3 pays $50).
  - [x] Database update applied 12/14 (`20261214191414_brake_plus`, feature still off). 2,258 closed dates filled, fingerprint MATCH, no new advisor warnings.
  - [x] Live 12/14: database update, then the code, then `20261214192025_brake_plus_turn_on` for Linn and Centralia. Public smoke test passed.
  - [x] Dylan checked the live Brake Plus page 12/14: looks good.
  - [ ] Answer Brake Plus on the two Linn deals booked 12/14 before it went live (stock 320183 and 320360A).
  - [x] Goal raised to 75% (Dylan, 12/14): goal bar at the top of the page, and every percentage is green at 75% or more, yellow 55 to 74%, red under 55%. The table sets the totals apart from the days.
  - [x] Salesperson table shows WTD, MTD and YTD (sold, closed, %); commission and waiting columns removed (Dylan, 12/14). Commission stays in the store boxes, the click-through and the payroll download.
  - [x] Sales leaderboard: Brake Plus MTD and Brake Plus % columns, shown only when a Brake Plus store is in view. Counts deals closed in the month, same as the Brake Plus page.
  - [x] Applied 12/14: `20261214194857_brake_plus_required_for_open_deals` (the rule goes by closed date, not sale date). Fingerprint MATCH, no new advisor warnings.
  - [ ] Answer Brake Plus on the 6 deals closed 12/14 without one. Centralia: 629144, 177532A, 305100A, 553624a. Linn: 4048A, DHL1101.
  - [x] Per-store pay week (Dylan, 12/16): Linn runs **Wednesday to Tuesday**, Centralia stays Thursday to Wednesday. Column `stores.brake_plus_week_starts_on` (0 = Sunday; default 4 = Thursday). Linn's first week becomes 12/14 to 12/15. Applied to production 12/16 as `20261216200721_brake_plus_week_start.sql`: Linn = 3 (Wednesday), Centralia = 4 (Thursday). Permission suite all PASS (new W18f), security advisor nothing new, `npm run db:verify` MATCH on all 13 kinds.
  - [x] Pay week arrows look switched off, not loading, when there is no other week (12/16).
  - [x] Removed the Pay week / Month to date / Year to date / Custom dates pills (Dylan, 12/16): the page always shows one pay week, picked with the arrows or the weekly history; the table already has WTD, MTD and YTD.
  - To turn it on for another store: set `stores.brake_plus_start` (by migration). Rates live in `lib/brake-plus/compute.ts`.

## Product: Marketplace (dealer-to-dealer, DealerACQ clients only)

- [ ] 🚗 **Marketplace tab** (Dylan's idea, 12/12). Dealers list their own cars for sale and every other DealerACQ client can see them. Listing is nearly automatic because the VIN, year/make/model, miles and price are already in the daily inventory upload. Selling points: move aged cars quickly, and reach other dealers' frontline inventory across the country.
  - Dylan's starting idea on fees: $0 to sell, $100 to $250 to buy. Not decided.
  - **Suggested order (Claude, 12/12; Dylan to decide):**
    - [ ] **Step 0, ask first:** ask the 20 Group dealers and early clients whether they would list cars, what they'd pay, and what they use today (ACV, OPENLANE, Dealerslink).
    - [ ] **Step 1, inside one group:** flag aged cars that sell better at a sister store and suggest the transfer. Useful with a single client and shares nothing outside the group.
    - [ ] **Step 2, listing board across groups:** one-click "List this car", search, saved alerts, and a "contact the seller" button. The dealers handle payment, title and transport themselves. No fee while the network is small.
    - [ ] **Step 3, matching:** tell a seller which dealers sell that car well, and tell a buyer when a car on their buy list is listed. Needs each dealer's consent to use their sales history this way.
    - [ ] **Step 4, transactions and buy fees:** only once there is steady volume.
  - **Must have before any cross-group sharing:**
    - [ ] 🔒 Off by default. A dealer chooses each car (or sets a rule, such as "over 60 days") and who in the store may list.
    - [ ] 🔒 Listings live in their own table holding only the shared fields. Never open `inv_units` to other groups: it also holds cost, MMR, markup and days on the lot. Add permission-suite checks for it.
    - [ ] 🔒 Let a dealer hide listings from chosen groups (local competitors).
    - [ ] 📄 Ask the attorney: whether listing cars, or charging a per-car buy fee, needs an auction, dealer or broker license in Missouri and other states; marketplace terms (condition disclosure, disputes, DealerACQ not a party to the sale); and dealer consent in the agreements.
    - [ ] 📄 Confirm the vAuto license or partner contract allows showing its data and photos to other dealers.
  - **Data gaps:** uploads give a photo count, not the photos, and there are no condition details. Until the vAuto connection exists, sellers need to add photos and a short condition form by phone.
  - 314 Logistics could quote transport on these sales, as a separate company with its own agreement. Dealers stay free to use any carrier.

## Product: speed & code quality

- [ ] 🚗 **Load deals page by page from the database** (the Deals page currently loads every deal on each visit). Fix the paging sort so it's unique.
- [ ] 🚗 **Pre-compute or cache the heavy reports** (Profit Center, Trades, Sold vs. Stock, Pricing Discipline, Inventory).
- [ ] 🚗 **Merge the new-deal and edit-deal forms** into one shared form.
- [ ] 🚗 **Split the largest files:**
  - `UpdatePendingForm.tsx` (2,670 lines);
  - `CohortClient.tsx`;
  - `NewDealForm.tsx`;
  - `PurchaseDetail.tsx`;
  - `SetupClient.tsx`.
- [ ] 🚗 **One consistent styling system** (Inventory Command and Acquire use inline colors, the rest uses Tailwind).
- [ ] 🚗 **Better phone and tablet layouts** for the big tables. (12/17: every page now fits a phone with no sideways scrolling; wide tables scroll inside their own box.)
- [ ] 🚗 **Empty states and help text** on every page.

## Product: design audit fixes (✅ LIVE 12/17)

Full design audit of every page at 1440, 1024, 768 and 390 wide, then fixes on branch `fix/design-audit`.
- [x] **Live** on www.dealeracq.com since 12/17 (`dpl_B3VpdvgPDGCB6aNWV5LX2W55o9LT`). Smoke-tested: all 16 app pages fit at 390 and 1440 wide, page titles correct, security headers present, forgot-password returns 400 for a bad email and the same OK for any address.
- [x] Dylan tested "Forgot password?" with his own email on 12/17: the reset email arrived and the link worked.
- [x] Inventory Command summary tiles wrap instead of squeezing into one letter per line; tab reads "DealerACQ Purchases"; Subprime heading is a flat 115%; Trends newest first.
- [x] Dashboard store cards reflow (5 → 3 → 2 columns), no gap on tablet/phone, one-line rows for stores with no deals.
- [x] Sales Registry: year/make/model always visible (Store hides first, then Department), 50 per page, display-only name capitalization.
- [x] One store filter everywhere (`components/ui/StoreFilter.tsx`): 3 stores or fewer = buttons, 4+ = dropdown; short names ("Centralia").
- [x] Dollar amounts never break across lines (KPI values shrink to fit).
- [x] Calendar is a day list on phones; past days dimmed instead of struck through.
- [x] Home page side margins fixed; "View the Demo" button; full logo on phones.
- [x] New Deal: VIN first; required fields stay red.
- [x] Acquire fee shows $500/car (Billing and admin group page).
- [x] Page headings use page names (not all caps); every page has its own browser tab title.
- [x] Left menu folds into the Menu button below 1280 wide.
- [x] Profit Center filters in one compact panel; Pricing Discipline "missing list price" list folds into a banner; Sold vs Stock shows 25 at a time; Trades by week for short ranges; Billing "coming soon" buttons greyed out.
- [x] Performance tabs no longer reload the whole page.
- [x] Login: "Forgot password?" (new `/api/auth/forgot-password`, rate-limited, never reveals whether an account exists). Test end to end on the live site.
- [x] Jim Butler stores still tag cars "Dylan Purchase" (store setting `purchase_source_name`, stored on existing cars). Decided 12/17: leave it as is.
- [ ] Footer privacy / terms / contact pages (need Dylan's wording).
- [ ] Demo screens for Buy Sheet, Acquire and Inventory Command.
- [x] Demo Profit Center ignores the month picker. (Fixed 12/17: the date range filters the demo data.)
- [x] Demo Dashboard, Sales Registry and Profit Center rebuilt to match the live pages (12/17), on demo data only. Pages the demo lacks show a lock and point to sign-up.
- [ ] Later: share the live Dashboard/Registry pieces with the demo (export them with swappable links) so the demo can't drift from the live pages again.
- [x] Purchases page loads slowly. (Fixed 12/17: lookups run together, about 3x faster on the database side; no behavior change.)
- [ ] Purchases: stage history is capped at 1,000 records, and Jim Butler has hit it, so "days in step" can be off on older cars. Small fix; Dylan to OK.
- [x] Expired sign-ins showed an error screen instead of the login page (in Vercel's error log since 9/13, 37 times). Fixed 12/18 in `middleware.ts`: signed-out or expired visits to /app and /admin go to /login before any page runs; a Supabase outage still shows the retry page.
- [ ] Remove the old `components/AcquireStorePills.tsx` and unused store-label helpers once nothing uses them.

## Business & growth

- [ ] 🏢 **Pick the company type: C-Corp or LLC** (attorney Vince Taormina, 12/8: decide by the end of that week or early the next; Dylan leaning C-Corp on 12/9). He recommends a Missouri C-Corp from the start for the QSBS tax break on a future sale and easy stock options (about a 10% non-voting option pool, 4-year vesting). Have a CPA confirm the QSBS details (whether an LLC converted later can qualify, and the tax-free cap). Once decided, rename "DealerACQ LLC" throughout the drafts, the meeting plan and this roadmap. If C-Corp, the S-corp revisit below no longer applies.
- [ ] 🏢 **Vince is the registered agent** (as for 314 Logistics). He registers it when the company is formed.
- [ ] 🏢 **Dylan: tell Thrive Co** a new company is using the 222 S Meramec Ave, Suite 202 virtual office, as a separate account (about $65/month more). Attorney says the shared address is fine.
- [ ] 🛡️ **Insurance:** general liability plus cyber insurance (data breach) for DealerACQ, with E&O worth considering. Vince is connecting Dylan with Joe Blye, his commercial insurance broker. Vince also said 314 Logistics needs general liability.
- [ ] 📄 **Waiting on the attorney (12/8):** whether Acquire needs a dealer or broker license (and whether 314's transport authority matters), whether subscriptions need sales tax (he thinks not), and the authorized-user form. Dylan sends him the drafts and a follow-up with the remaining questions (list in the meeting plan).
- [ ] 📧 **Dylan: add support@, privacy@ and legal@dealeracq.com as aliases in Google Workspace** so all three reach his inbox. The draft agreements use them: support@ for help and cancellations, privacy@ in the Privacy Policy, and legal@ for formal notices on the Order Form.
- [ ] 📄 **Federal trademark for "DealerACQ"** (long term; taken off the 12/8 attorney agenda). File in the LLC's name, after a clearance search for conflicting names. About $350 per class (42 for the software, maybe 35 for Acquire) plus attorney fees; about 12 to 18 months to register. Do it before heavy spending on marketing.
- [ ] 💵 **Revisit the S-corp tax election with a CPA in 2027, once DealerACQ is making money** (decided 12/8: not now). Bring that year's Jim Butler W-2 pay and DealerACQ's profit. Jim Butler wages count toward the Social Security cap first, so the savings may be small. The election (IRS Form 2553) is due about 2½ months into the year it should apply.
- [ ] 💵 **Decide pricing:** free Log tier, Analyze per rooftop, Acquire per car plus a share of the gross, and an annual discount. Model the options together.
  - **12/8: no prices in any agreement.** These are Dylan's internal starting list prices only (website and sales talk), changeable at any time for new dealers. Each dealer's Analyze and Acquire prices are filled in on its one-page Order Form; the MSA lets DealerACQ change an existing dealer's fees with 30 days' email notice (annual prepay is fixed for its year).
  - **Starting list prices set 12/7 (internal, not final):**
    - Log: free. DealerACQ can end it or start charging with 30 days' notice. Don't say "free forever".
    - Analyze, per store per month, with every store in the group at the same rate: 1 store $3,000; 2 stores $2,500 each; 3 to 5 stores $2,000 each; 6+ stores custom (Enterprise).
    - Annual prepay: 12 months for the price of 10, not refundable.
    - Acquire: $500 per car on top of Analyze. The app's 10%-of-gross commission is Dylan's own Jim Butler pay plan, not a DealerACQ fee. Jim Butler stays free indefinitely (12/7) and is on hold pending the attorney's advice.
    - Month to month, cancel with 30 days' notice. ~~Trials convert to paid automatically, with a reminder email 10 days before the first charge.~~ **Dropped 12/8: no free trials of Analyze.** Log is the only free option; Log dealers accept every agreement except the Order Form (no payment terms, since nothing is owed).
- [ ] 💵 **Website pricing:** show the plans on dealeracq.com: Log free, the Analyze tiers, "6+ stores: contact us for pricing", and Acquire as a $500-per-car add-on. Do it once pricing is final.
- [ ] 💵 **App pricing:** `lib/billing.ts` still has a flat $2,500 default (`DEFAULT_MONTHLY_PRICE_CENTS`). Change it to a per-group price that Dylan can edit (copied from that group's Order Form), with the current list price only as a suggestion, and update the Billing page to match. Prices must be easy to change without a code change.
- [ ] 💵 **Acquire fee per group:** a per-group fee set from that group's Order Form (starting list price $500 per car), and keep the 10%-of-gross calculation available as a per-group option (today it tracks Dylan's Jim Butler pay plan; another pricing structure for other groups is possible later).
- [ ] 💵 **Bill through QuickBooks Online** (decided 12/8, for the foreseeable future): monthly subscriptions as recurring invoices, Acquire per-car fees as regular invoices, paid by ACH or card through QuickBooks Payments, or by check.
  - Use a **separate QuickBooks Online company for DealerACQ LLC**, with its own bank account. Never put DealerACQ in 314 Logistics' books.
  - **Decided 12/8: order forms and anything with pricing are signed in DocuSign** (Dylan already uses it for 314 Logistics). QuickBooks only bills, using the prices on each dealer's signed order form.
  - The app's plan and billing status are updated by hand for now (dealer starts, stops, pays late or is suspended).
  - Sales tax: asked the attorney on 12/8; confirm with a CPA. QuickBooks can calculate it on invoices if needed.
- [ ] 💵 **Stripe (later, only if needed):** ~~Connect Stripe for subscriptions, invoices (card or ACH) and Acquire per-car charges.~~ Replaced by QuickBooks Online on 12/8. Revisit if there are dozens of dealers, if the app should track payments and suspend late dealers automatically, or for self-serve online sign-up with payment.
  - Notes kept: Stripe Billing (subscriptions) and Stripe Invoicing (per-car fees); ACH fees typically lower than QuickBooks' (check current pricing); Stripe Tax for sales tax; Stripe can sync to QuickBooks; the app already tracks each store's plan and billing status, so a Stripe link would update those from real payments. Considered and set aside on 12/8: Stripe checkout with an "I agree" box as the order form. Open the account in the LLC's name and EIN.
- Billing terms (apply to QuickBooks billing):
  - Agreed terms (12/7): one invoice per group per month on a billing day chosen per group, due in 30 days; accept ACH, card or check (mark check payments paid by hand).
  - Late payment: email a notice at 7 days late; suspend access if still unpaid 7 days after that notice. Suspension never deletes data.
  - ~~Trial reminder email 10 days before the first charge.~~ Not needed: no free trials of Analyze (decided 12/8).
- [ ] 💵 **Cross-dealer benchmarks** ("your Tahoe gross vs. similar stores"), once the data agreement allows anonymized use.
  - Long term (Dylan, 12/7): not useful until there are about 15 to 20 dealers. The first agreements leave out any right to use combined data. When it's time, add a consent clause (opt-in or opt-out, decided with the attorney) and get existing dealers' agreement.
- [ ] 💵 **Follow up on the 20 Group offer** and decide whether to restore the external sales sections on the landing page.
