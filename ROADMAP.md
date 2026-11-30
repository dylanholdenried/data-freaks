# DealerACQ roadmap & running checklist

The master to-do list from the November 2026 deep dive. Check items off (`[x]`) as they ship,
and add new items as they come up. Nothing here is deleted. Finished items stay checked so
there is a record.

**Last updated:** 2026-11-30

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
- [ ] 🧰 **Dylan smoke test:**
  - log in with MFA;
  - enter one deal (checks the pending-sale fix);
  - open Admin → Users.
- [ ] 🧰 After go-live: upload one real vAuto export through Inventory Upload to confirm it on real data.
- [ ] 🧰 Let Claude Code push to GitHub, or keep running the push commands by hand. The auto-mode safety check blocks `git push`.
- [ ] 🧰 Small cleanup: `/app/*` pages log a harmless `Cannot read properties of null (reading 'id')` when a logged-out visitor is redirected (`user!.id` in page files). Add an early redirect.

---

## Phase 2: Security, before the first paying customer

- [ ] 🔒 **"View as user" truly read-only.** Rebuild impersonation so it never logs in as the user for real. It should be view-only, time-limited, and logged every time (logged *before* access, failing closed).
- [ ] 🔒 **Verify email ownership on sign-up.** Send a real verification link, and block approval until the email is confirmed. Never auto-confirm self-signups.
- [ ] 🔒 **Admin invites of an existing unconfirmed account.** Reset or recreate the account instead of reusing a password someone else set.
- [ ] 🔒 **Working rate limits on Vercel** (Upstash/Vercel KV or Vercel firewall rules) for login, magic link, sign-up, set-password and MFA. Use Vercel's real client IP header.
- [ ] 🔒 **Google Analytics on marketing pages only.** Remove it from `/login`, `/set-password`, `/auth/*`, `/mfa`, `/app/*` and `/admin/*`, and remove the hard-coded default ID.
- [ ] 🔒 **View Only users must not edit Black Book values** (`inv_write_down_bb_manual` policy → `can_mutate_store`).
- [ ] 🔒 **Acquire buyer list.** Only group admins (and owner admins with MFA) can manage it, not store admins.
- [ ] 🔒 **Records can't link to another group's data.** A database check that a deal's department, source and salespeople belong to the same store. Add store scoping to the `createDeal` and `toggleAcquireBuyer` writes.
- [ ] 🔒 **Suspended or canceled groups and stores lose access** (`accessible_store_ids()` checks status).
- [ ] 🔒 **Store access grants must stay inside the user's own group** (database check on `user_store_access`).
- [ ] 🔒 **Only platform staff can add to the global vehicle catalog** (`ensure_vehicle_model`).
- [ ] 🔒 **Deal "created by" history can't be faked** (`log_deal_created` uses the session user).
- [ ] 🔒 **Tighten `dealer_group_requests` inserts** (no naming arbitrary group IDs).
- [ ] 🔒 **Every action checks the user is active** (shared `requireActiveProfile()` helper).
- [ ] 🔒 **Changing a password requires the reset link or re-login**, not just being logged in.
- [ ] 🔒 **Generic error messages.** Don't reveal whether an account exists, and don't echo database errors.
- [ ] 🔒 **Turn on leaked-password protection** in Supabase Auth (HaveIBeenPwned check).
- [ ] 🔒 **Turn on email confirmation** in Supabase Auth (currently auto-confirm).
- [ ] 🔒 **Add a Content Security Policy** and `frame-ancestors 'none'`, and add HSTS preload.
- [ ] 🔒 **Exported CSVs are safe from formula injection** (neutralize leading `= + - @`).
- [ ] 🔒 **Database hygiene from the Supabase advisor:**
  - set `search_path` on `list_price_enforced_from`;
  - remove the legacy `current_group_id()` function if it's unused;
  - review GraphQL exposure (turn off `pg_graphql` if it's not used);
  - revoke `EXECUTE` from `PUBLIC` by default on new functions.
- [ ] 🔒 **Stop granting full table access to `authenticated` by default** on future tables.
- [ ] 🔒 **Remove the legacy `OR id = auth.uid()` profile matching** once all profiles have `user_id` (make `user_id` NOT NULL).
- [ ] 🔒 Confirm with Dylan: `kinseybailey13@gmail.com` (View Only, Jim Butler) is a known person.

---

## Phase 3: Trust & operations (needed for the data agreement)

- [ ] 🧰 **Point-in-time recovery** (Supabase add-on), plus one test restore.
- [ ] 🧰 **Error alerts** (Sentry or similar), so problems are known before dealers report them.
- [ ] 🧰 **A staging copy of the app** with its own database and fake data. Changes get tested there first.
- [ ] 🧰 **Project files match the live database.** Export the live schema into the repo, and from then on make every database change through tracked migration files only (`supabase db push`).
- [ ] 🧰 **Automated tests** for the core math (gross, pace, roll-ups, imports, Profit Center).
- [ ] 🧰 **Automatic checks on every change** (GitHub Actions: type check, lint, tests, build).
- [ ] 🧰 **Set up ESLint** (it has never been configured).
- [ ] 🧰 **Set up Resend for activation emails:**
  - Create a Resend account and verify a sending domain.
  - Add `RESEND_API_KEY` and `EMAIL_FROM` (e.g. `DealerACQ <onboarding@dealeracq.com>`) to Vercel (Production + Preview) and `.env.local`.
  - The code is already wired: [`lib/email/resend.ts`](lib/email/resend.ts) sends on **Activate Auto Group** ([`app/admin/provision-actions.ts`](app/admin/provision-actions.ts)).
  - Verify: activate a test request, and the inbox gets the activation email with a `/login` link.
- [ ] 🔒 **Access log dealers can see:** who viewed or exported their data, and when.
- [ ] 📄 **Written security summary for dealers:**
  - where data is stored, and encryption;
  - who at DealerACQ can see it;
  - backups, and how long data is kept;
  - deletion on cancellation;
  - breach notification.
- [ ] 📄 **Customer data agreement** (lawyer-reviewed) covering:
  - the dealer owns their data;
  - use limited to providing the service;
  - **decision on anonymized, combined data for benchmarks and Acquire**;
  - export and deletion on cancellation;
  - breach notice timeline;
  - list of outside processors (Supabase, Vercel, Resend, Google);
  - confidentiality, liability, and term.
- [ ] 📄 **Terms of service and privacy policy** on the website.

---

## Product: make it work for every dealer group (not just Jim Butler)

- [ ] 🚗 **Move hard-coded Jim Butler rules into per-store settings:**
  - targets (225 units, 45-day turn, $4k gross);
  - subprime thresholds;
  - stock-number source rules (`acq-source.ts`);
  - "DH" purchase codes;
  - the 10% Acquire commission;
  - write-down eligibility (`isJimButlerStore`);
  - time zone (`America/Chicago`).
- [ ] 🚗 **Rename "MidMO Inventory Command" to "Inventory Command"**, and make the `midmo.ts` palette generic.
- [ ] 🚗 **Finish the Data Freaks → DealerACQ rename** (package name, README, emails, `supabase/config.toml`).
- [ ] 🚗 **Rewrite the README** (it's outdated V1 notes).
- [ ] 🚗 **Dealers upload their own data:** inventory exports and deal history, with guidance and validation.
- [ ] 🚗 **Self-serve onboarding checklist:** stores → departments → salespeople → first upload → invite team.
- [ ] 🚗 **The demo runs the real app on demo data** (replacing the separate demo copy).
- [ ] 🚗 **Remove dead code** (`ArchivedSalesSections.tsx`) and stray files (`.DS_Store`), and add `tsconfig.tsbuildinfo` to `.gitignore`.

## Product: automate the data (vAuto + AutoMate first)

- [ ] 🚗 **Step 1: email-in uploads.** Each store gets a private address, and vAuto's scheduled report emails go there and are imported automatically.
- [ ] 🚗 **Step 2: apply to the vAuto (Cox Automotive) partner program.**
- [ ] 🚗 **Step 2: apply to the AutoMate DMS partner/API program.**
- [ ] 🚗 **Evaluate a DMS data aggregator** (e.g. Authenticom) to cover CDK, Reynolds, Dealertrack and others through one connection.
- [ ] 🚗 **Deals come in from the DMS automatically.** The sales log becomes "review and add context".

## Product: Acquire (software for dealer buyers + DealerACQ's own buying team)

- [ ] 🚗 **Buyers as real users:** DealerACQ buyers and dealer in-house buyers, each seeing their assigned cars.
- [ ] 🚗 **Commission rate per group or per buyer** (replacing the hard-coded 10%).
- [ ] 🚗 **Two modes:**
  - dealer-run (the dealer's own team uses the pipeline);
  - DealerACQ-run (our team buys, the dealer approves and watches).
- [ ] 🚗 **A "buy list" per store,** generated from Profit Center and Sold vs. Stock ("cars to buy this week").
- [ ] 🚗 **Dealers can edit their own Acquire pipeline** in dealer-run mode (today only platform staff can).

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
- [ ] 🚗 **Better phone and tablet layouts** for the big tables.
- [ ] 🚗 **Empty states and help text** on every page.

## Business & growth

- [ ] 💵 **Decide pricing:** free Log tier, Analyze per rooftop, Acquire per car plus a share of the gross, and an annual discount. Model the options together.
- [ ] 💵 **Connect Stripe** for subscriptions, invoices (card or ACH) and Acquire per-car charges.
- [ ] 💵 **Cross-dealer benchmarks** ("your Tahoe gross vs. similar stores"), once the data agreement allows anonymized use.
- [ ] 💵 **Follow up on the 20 Group offer** and decide whether to restore the external sales sections on the landing page.
