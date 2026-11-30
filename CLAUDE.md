# DealerACQ: notes for Claude

DealerACQ (formerly "Data Freaks"; the repo, package and Vercel project still use that name) is a
sales-log and acquisition-intelligence platform for used-car departments of auto dealer groups.
Next.js 14 App Router + TypeScript + Tailwind, Supabase (Postgres, RLS, Auth), Resend email,
Upstash Redis (rate limits), hosted on Vercel at https://www.dealeracq.com.

## Who you're working with
- **Dylan** is the solo founder. He's **not technical**: explain plainly, give click-by-click steps,
  and say what something means for his dealers.
- **Ask before changing anything.** Nothing goes live without his explicit OK.
- Dealer data is confidential. Zero tolerance for cross-tenant leaks.
- **`ROADMAP.md` is the running master checklist.** Tick items `[x]` as they ship, add new findings,
  never delete items, and update it at the end of each piece of work.

## Accounts and IDs (DealerACQ only)
- **Supabase project `wcovtrhaynfvufwdcyjm`** (org "DealerACQ", Pro plan). This is the **production** database.
- **Vercel** team `team_EaxTN3bNjidpsm0Kkcc8fJ91`, project `data-freaks-app` (`prj_uyVlJdn7yr3INSzfTLpfd6Ed8vYH`).
  - Production deploys from `main`.
  - Preview deploys are behind Vercel SSO.
- **GitHub:** `dylanholdenried/data-freaks`.
- **Keep 314 Logistics separate.** Its Supabase project `jtguajtmudoljfqoqbgo` is a different product. Never touch it for DealerACQ work.
- **`.env.local` points at the PRODUCTION database.**
  - Running the app locally uses real data.
  - Never print secret values. Check them only by their shape or behavior.

## How we ship (follow this every time)
1. **Make a new branch** per change (e.g. `security/...`, `fix/...`).
2. **Verify locally:** `npm run typecheck`, `npm run lint` (0 errors), `npm test`, and `npx next build` (a fresh build).
   GitHub Actions (`.github/workflows/checks.yml`) runs the same four on every push. Add tests next to new math (`lib/**/*.test.ts`).
   The CSP only applies in production mode, so test it with `next build && next start`.
3. **Database changes:**
   1. Write a migration in `supabase/migrations/`.
   2. **Test it first on the live DB inside a forced rollback.** Run one `DO` block that `EXECUTE`s the migration, runs the checks, and ends in `RAISE EXCEPTION`, so nothing is saved.
   3. Apply it with Supabase `apply_migration`.
   4. **Rename the file to the version Supabase recorded** (check `supabase_migrations.schema_migrations`).
   5. Re-run the permission suite and the security advisor.
4. **Permission suite:** `supabase/tests/permissions.sql`.
   - It runs 39 role checks with throwaway fixtures, all rolled back.
   - To test an unapplied migration, replace the `-- @@MIGRATION@@` line with `execute $mig$ ... $mig$;`.
   - Every line must say PASS.
5. **Claude's `git push` is blocked by the auto-mode safety check.**
   - Commit locally, then give Dylan the exact command in a `powershell` block, e.g.
     `git -C C:\dev\DealerACQ push origin <branch>:main`.
   - Check main hasn't moved first: `git rev-list --count HEAD..origin/main` should be `0`.
6. **After go-live:**
   - Confirm the Vercel deployment is READY.
   - Smoke-test www.dealeracq.com: pages, headers, and the relevant feature.
   - Update ROADMAP.md.
7. **Test cross-feature side effects end to end before go-live.** For example, saving a deal moves the matching Acquire car to Pending Sale. A Phase 1 change once broke this silently.

## Gotchas learned the hard way
- **The repo can't rebuild the DB.**
  - Some tables were created by hand, and `supabase/schema.sql` is stale (marked DO NOT RUN).
  - Inspect the live schema before writing SQL. Fixing this is a Phase 3 item.
- **`deals` has no `updated_at` column.** Order by `created_at`.
- **`profiles.user_id` is NOT NULL and must equal `id`** (CHECK constraint).
  - Profiles can only be created by the server (service role) or directly in the DB.
  - `owner_admin` rows are locked from the API.
- **Default privileges are revoked.** New tables and functions get **no** access for `authenticated` or `anon`.
  - Every migration must `GRANT` explicitly and enable RLS.
  - Security-definer functions must set `search_path`.
- **Access model:**
  - `accessible_store_ids()` gates all dealer data: platform staff need MFA (aal2); everyone else needs an active profile, group_admin of the group or explicit `user_store_access`, and a store/group that isn't canceled or disabled.
  - `dealer_groups.status` `pending` still has access. Only `disabled` or `rejected` (or `is_active=false`) cut it.
- **Roles:** `owner_admin` > `platform_admin` (both platform staff, MFA required) > `group_admin` > `store_admin` > `store_viewer` (View Only).
- **"View as user" (impersonation) was removed.** `lib/view-only.ts` holds the View Only checks.
- **Fonts are self-hosted** in `lib/fonts` via `lib/da-fonts.ts`. Don't use `next/font/google`: its build-time fetch fails on Vercel.
- **The CSP is in `next.config.mjs`** (production only). Any new external script, connect or image origin must be added there.
- **Browser Supabase traffic goes through the same-origin `/sb` proxy.**
- **Rate limits:** `lib/rate-limit.ts` uses Upstash (`KV_REST_API_URL` / `KV_REST_API_TOKEN`) with an in-memory fallback.
- **Email links use `NEXT_PUBLIC_SITE_URL`** (the production domain), so sign-up and invite flows can only be tested end to end on the live site.
- **Sign-ups must confirm their email (`/verify-email`) before an admin can approve them.**
- **Vercel runtime logs aren't visible through the MCP tool.** Verify behavior directly (requests, DB state, the Upstash Data Browser).

## Open loose ends (as of 2026-11-30)
- Ask Dylan who `kinseybailey13@gmail.com` is (View Only at Jim Butler, last seen 9/25). Disable the account if unknown.
- Confirm the next real deal matching an Acquire car auto-moves it to Pending Sale.
- **Next:** Phase 3 (trust & operations) in `ROADMAP.md`. Then the product items, including the make/model catalog.
