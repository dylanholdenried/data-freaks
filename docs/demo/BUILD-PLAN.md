# DealerACQ Demo Environment: build plan

Status: **plan, approved in principle by Dylan 12/15/2026; nothing built yet.**
Branch: `demo/environment` (working folder `C:\dev\DealerACQ-demo`).

## What we're building

A second copy of DealerACQ at **demo.dealeracq.com**, with its own Supabase database that holds only
made-up data. Dylan or Kyle sign in as a group admin and walk a prospect through every tab on a
video call. The data is reset every night (and on demand), so anything clicked or saved during a
demo disappears.

## Decisions so far (Dylan, 12/15)

| Topic | Decision |
|---|---|
| Where it lives | Separate site + separate Supabase project (never the production DB) |
| Group | 3 stores: one Ford, one Toyota, one Hyundai (no Kia). Each has a New and a Pre-Owned department |
| Finance types | Prime, Subprime, Cash, **Lease** (lease already exists in the database and most screens) |
| Volume | ~100 sales / dept / month (~200 / store, ~600 / group); 130-150 cars in stock per dept |
| Gross | New front **≤ $500**; Used front **~$1,400-1,500** overall (set by source, below); Back **$1,500-2,000** |
| Used gross by source (12/15) | New car trade ~$2,000 front / $1,700 back; DealerACQ ~$1,450 / $2,050; used car trade ~$1,300 / $1,350; auction ~$800 / $1,600; plus street purchases, lease returns, internal transfers |
| Turn | Group target 45 days; winners 20-30 days; losers 75-90+ |
| Salespeople | 12-14 per store; average 13-15 cars/month; stars 25-30+, weak ≤ 10 |
| Dates | Rolling last 12 months, always ending "today" |
| Acquire | Hired ~6 months ago; buys **15-20 cars / month per store** (~50-60 for the group); turn counted from the purchase day, a little slower than trades (shipping); more trades and back end; slight volume increase; show before vs after |
| Inventory Command | Pre-Owned only (as today); **per-store targets** replace the hard-coded 225 / 45 / 5 |
| Jim Butler-only | Write Down and Brake Plus are not in the demo |
| Existing `/demo` page | Left as is |
| Logins | One dedicated **group admin** demo login. Prospects never get their own login |
| Reset | After every demo (nightly automatic + a "reset now" button) |
| New feature | **Wholesale** page (demo first, live later) |
| Names | **Localhost Auto Group**: Localhost Ford, Localhost Toyota, Localhost Hyundai |
| Staff-only screens | Pricing Discipline and Acquire Performance/Cohort open to group admins **in the demo only**; decide for live later |
| Demo code | The demo site deploys from its own `demo` branch |
| Cost | $10/month demo database approved; Dylan turns the org spend cap on |

## Phases

### Phase 0: Live-app fixes and generalizing (normal ship process, each with Dylan's OK)
**✅ Done and live 12/15** (see ROADMAP, "Phase 0" under "make it work for every dealer group").

These help real dealers too, so they go to the live app through the usual branch → checks → OK → push.

1. **Inventory Command reads the oldest history, not the newest (live bug, found 12/15).** Trends loads
   the *first* 60 days of metrics and the *first* 2,000 movements / price actions. Linn already has
   96 days and 2,350 movements, so its charts stop around late October. Fix: load newest-first.
2. **Per-store Inventory Command targets** (stock, turn days, time-to-line days; plus photo count and
   stale-price days), a new table like `store_score_settings`, group default = today's numbers so
   Jim Butler sees no change. Editable in Setup.
3. **Leaderboard columns** are hard-wired to "New Chevy" and "New CDJR". Make them follow each
   store's own New department(s).
4. **Lease** in Profit Center's Department Performance (today it shows Prime / Subprime / Cash and
   lumps everything else) and in Inventory Command's source-health pills.
5. **Acquire stock-number rules** are hard-wired to Linn (DHL) and Centralia (DHC) and to a source
   named "Dylan Purchase". Make the prefix a store setting and the source name generic ("DealerACQ
   Purchase"), keeping Jim Butler's current behavior.
6. Rename the "MidMO Inventory Command" heading to "Inventory Command".

### Phase 1: The environment (needs Dylan's clicks and a $10/month Supabase project)
**✅ Done 12/15. demo.dealeracq.com is live** (empty until Phase 2).
- Supabase `bvqlsibpmvaqrwmjslfe` ("DealerACQ Demo"); sign-ups off; login `demo@dealeracq.com` (password: Dylan).
- Vercel project `dealeracq-demo` (`prj_cU3djkIPM56PsuMD0ozR6NMSaxQ5`), production branch `demo`;
  pushes to `main` are skipped there. Env: demo URL + anon key, `NEXT_PUBLIC_SITE_URL`,
  `NEXT_PUBLIC_DEMO_MODE=1`, and the demo service key (Production only). DNS: GoDaddy CNAME `demo`.
- Demo-mode code (`lib/demo.ts`): banner, refuses to run against the production project,
  `/` and `/signup` go to `/login`, noindex, staff-only pages open to the demo group admin.
- `supabase/demo/catalog.sql` (37 makes, 313 models) and `supabase/demo/setup.sql` (group,
  3 stores, 6 departments, Inventory Command targets, demo profile) are loaded; the reset reuses them.
- Not done: `supabase/migrations_demo/` (created when Wholesale needs it). Polish for later: hide the
  login page's "View Demo / Sign up / Request access" links and the 314 Logistics sidebar link in the
  demo; a React hydration warning (#425/#422) on the dashboard, likely the live clock (check on live too).

1. New Supabase project in the DealerACQ org (Postgres 17), built from `supabase/migrations/`
   plus a demo-only folder `supabase/migrations_demo/` (new features we're trying first, e.g.
   Wholesale). Turn on email/password sign-in; no email provider.
2. Reference data: copy the vehicle make/model catalog from production (catalog only, no dealer data).
3. New Vercel project `dealeracq-demo` from the same GitHub repo, deploying the **`demo` branch**,
   domain `demo.dealeracq.com`. Env vars: the demo Supabase URL and keys only. No Resend, Sentry or
   Google Analytics keys, so it can't send email or report anything.
4. Demo login: `group_admin` of the demo group, password sign-in.
5. A banner on every page: "Demo environment, sample data" (so nobody mistakes it for a real store).

### Phase 2: The simulator (the fake data)
**✅ Done 12/15. The demo database holds 12 months of data** (loaded 12/15; not yet reset nightly, see Phase 6).
- Code: `lib/demo-sim/` (pure, seeded, tested in `simulate.test.ts`). Load: `npx vite-node scripts/demo/load.ts`
  (needs the demo service key in `.env.local`; `--dry-run` checks without writing; `scripts/demo/report.ts`
  prints the calibration report). The seed comes from the date; if a seed misses a target the loader tries
  the next one, up to 10.
- Loaded: ~7,200 deals, ~2,800 trades, 120 daily inventory files per store (through the app's own import),
  ~170 Acquire purchases with stage history, goals, calendar, 39 salespeople, 8 F&I managers, 3 buyers.
- **Reworked 12/15 (Dylan's numbers):** each used car's front, back, days to sell and trade chance now come
  from its source (`SOURCE_PROFILES` in `lib/demo-sim/catalog.ts`), nudged by the kind of model. Ranking by
  gross: new car trades, DealerACQ, used car trades, auction. Internal Transfer added as a source.
  DealerACQ buys 15-20 a month per store; its cars' age counts from the purchase day (~45 days, a little
  slower than trades); ~30% bring a trade (lowered from ~50% on 12/18 to match Jim Butler). The lots run ~3% larger once DealerACQ cars flow, so used volume
  is up ~5-10%. `scripts/demo/sources.ts` prints the by-source table; `scripts/demo/sweep.ts` checks many
  dates (20/20 pass).
- Checked on the live site: dashboard, sales registry, calendar, leaderboard, Profit Center, Pricing Discipline,
  Trades, Inventory Command, Sold vs Stock, Acquire purchases, Buy Sheet, Buy-Box, Acquire Performance.
- Polish noted: Acquire on-lot board says "build to 225" (the app's own default target); Acquire purchase cards
  show the trade from the retail deal (fixed 12/15); the deals page HTML is ~6 MB for a year of 3 stores (fine, but slow-ish).

A TypeScript script (`scripts/demo/`) that simulates each store day by day for 12 months and
writes the results to the demo DB with its service key. **It refuses to run against the production
project id.** It uses a fixed random seed, so every reset produces the same story (shifted to today).

What it simulates, in order each day:
- **Inventory in:** trade-ins from that day's deals, auction buys, Acquire purchases (from month 7),
  lease returns, street purchases. Each car gets a valid-format VIN, a stock number in the store's
  pattern (e.g. `F24512A` trade, `F2451` purchase, `ACQ…` Acquire), mileage matching its age,
  cost, MMR and J.D. Power values, photos, website views.
- **Pricing:** initial price vs market, then markdowns around days 7, 14, 21, 30, varying by
  manager discipline.
- **Sales:** each department sells to its quota with seasonality (slow January, March tax-season
  subprime spike, strong December). Model profiles decide how fast a car sells and what it grosses.
  Each deal gets a salesperson (some split 50/50), an F&I manager, finance type, front and back
  gross, list vs sale price, sale books, and maybe a trade (which becomes inventory the next day).
- **New cars:** new-department deals with front ≤ $500, back $1,500-2,000, days-in-stock on each
  deal; new-car stock lists are not shown anywhere (Inventory Command is Pre-Owned only).
- **Wholesale:** aged units and unretailable trades go to auction; their outcomes feed the
  Wholesale page.
- **Inventory files:** the last ~120 days are written as daily vAuto-style files and loaded through
  the app's **own** import code, so Inventory Command, Sold vs Stock and Pricing Discipline numbers
  come from the same logic real dealers' data goes through.
- **Acquire:** buyers, 15-20 purchases a month per store for the last 6 months,
  every stage represented today, stage history with realistic dates, sold results, and a few honest
  misses (one arbitration, a couple of wholesale losses).
- Goals per department per month (hit some, miss some), F&I managers (2-3 per store),
  acquisition sources, store calendar (Sundays closed, holidays).

After writing, it prints a **calibration report** and fails if a target is off: units/month,
stock counts, average front/back by department, finance mix, turn by model group, salesperson
spread, Acquire volume.

#### Model profiles (Pre-Owned), the heart of the story
| Group | Examples | Turn | Front | Back | Trade-in rate |
|---|---|---|---|---|---|
| Stars | Tacoma, 4Runner, F-150, Wrangler, RAV4, Tucson (late model) | 18-28 | $2,600-3,400 | $1,900-2,400 | 50-60% |
| Solid | Camry, Explorer, Santa Fe, Highlander, Escape | 30-45 | $1,600-2,000 | $1,500-1,900 | 35-45% |
| Weak | Elantra (high miles), Edge, Malibu, Sonata | 50-70 | $600-1,200 | $1,000-1,500 | 20-30% |
| Dogs | Altima, Chrysler 300, Journey, older luxury (BMW 7, Infiniti Q50), EcoSport | 75-95+ | -$900 to $300 | $400-900 | 10-15% |

Plus a few surprises inside models (e.g. 2021-22 Tacomas under $35k are the sweet spot; Tucsons over
80k miles turn slowly). Store-level averages land in the agreed ranges.

#### Finance mix
Prime ~55%, Subprime ~20%, Cash ~15%, Lease ~10% overall. New departments carry most of the
leases; the Hyundai store carries more subprime. Cash deals have low back gross; subprime high.

### Phase 3: Before vs after Acquire (new, demo first)
**✅ Built 12/15 on branch `demo-impact`: Acquire → Performance → Impact tab.** Code: `lib/acquire/impact.ts` (tested in
`impact.test.ts`), `app/app/acquire/performance/tabs/ImpactTab.tsx`. Start = first DealerACQ purchase at the stores in
view; "before" = the same number of days just before (shorter if history runs out); Pre-Owned deals only,
any source. Headline tiles (gross a month, cars a month, DealerACQ gross per car vs auction, trade %), a
before/since table, a monthly bar chart (DealerACQ share in amber, start month marked, table view), and
sources since start. Deals load only when the tab is open. Demo shows +$58k gross and +12 cars a month,
DealerACQ $3,527 a car (+$1,027 vs auction), 49% trades vs 34%. Works for real stores too (matches deals to
purchases by stock number); goes to production later with Dylan's OK.

Nothing in the app compares before and after hiring us today. Add an **"Acquire impact"** view
(Acquire → Performance): Pre-Owned results for the 6 months before vs the 6 months since
Acquire started (turn, front, back, aged %, units over 60 days, gross per day of supply), and
Acquire-bought cars vs everything else over the same period. The simulator makes that story true:
DealerACQ cars out-gross the auction buys they sit beside (more back end), volume is up a
little, and the buying mix drifts away from slow models. Turn is about even, by design: DealerACQ cars
count from the purchase day and have to ship.

### Phase 4: Wholesale page (new, demo first)
**⏸ Tabled 12/16 (Dylan):** likely a Jim Butler-only feature for now, not worth the time yet. The design below and
the open questions (an "Appraised by" field, who edits, a Funded step, the auction list) wait until it comes back.

A wholesale registry: every unit that leaves through wholesale, from decision to money in the bank.
- **Each unit:** stock, VIN, year/make/model/trim, miles, where it came from (trade-in, aged retail,
  Acquire miss, lease return), why it's going (aged out, high miles, mechanical, trade not
  retailable), cost (book value), ACV or allowance if a trade.
- **Where it is (status):** Decided → Listed → In transit → At auction → Sold → Funded, plus
  No sale (re-run), Arbitration, Pulled back to retail.
- **Channel:** auction house and lane (e.g. Manheim, ADESA, ACV Auctions, a wholesaler, dealer
  direct), run date(s), floor price, sold price, sell fee, transport, any recon spent.
- **Money:** net = sold price - fees - transport - cost. Profit or loss per unit.
- **Reports:** by year range, odometer range, exit reason, channel / auction, source (which trades
  lose the most, and who appraised them), days from decision to funded.
- **Board view:** cars by status, like the Acquire board.
Lives in `supabase/migrations_demo/` and on the `demo` branch until Dylan approves it for live.

### Phase 5: Talk track
`docs/demo/TALK-TRACK.md`: a click-by-click script for Dylan and Kyle, tab by tab, with the
planted storylines and what to say about each. Written last, from the final numbers.
**✅ Written 12/16** from a tour of the live demo: a 5-minute version, a 20-minute version (8 stops), closing,
questions, what to avoid, and store personalities. While touring, fixed the demo purchase cards: every card was
missing "transport scheduled" and many a seller or CR grade, so Acquire showed 329 action items (now 6).

### Phase 6: Reset
A GitHub Action runs the simulator every night (about 2 a.m. Central) and on a "Run workflow"
click before a demo. Because dates are relative to today, the data always looks current.
**Built 12/16:** `.github/workflows/demo-reset.yml` on **main** (GitHub only runs scheduled jobs from the
default branch); it checks out this `demo` branch and runs `scripts/demo/load.ts` with the repo secrets
DEMO_SUPABASE_URL and DEMO_SUPABASE_SERVICE_ROLE_KEY. Cron 08:00 UTC (2 a.m. CST / 3 a.m. CDT). Takes about 5 minutes;
the demo is half-loaded for about 2 of them, so run it at least 10 minutes before a demo. Tested: the loader refuses the
production URL before sending anything. GitHub pauses scheduled jobs after 60 days with no commits to the repo.
**✅ Live 12/16:** secrets added, run #2 green in 5 minutes. Run #1 lost a connection mid-import, so requests now
retry up to 5 times and the job tries the whole reload up to 3 times.

## Things to know
- Talk-track numbers are approximate ("about 9 Altimas"), because the month-to-date views change
  with the day of the month.
- Wholesale and Acquire impact start in the demo only; moving them to the live app is a separate,
  normal ship once Dylan has tried them.
- Pricing Discipline and Acquire Performance are **staff-only** today, so a group admin can't see
  them, and Acquire is read-only for dealers. Decided: open them to group admins in the demo only.

## Demo database (created 2026-12-15)
- Supabase project **`bvqlsibpmvaqrwmjslfe`** ("DealerACQ Demo"), org DealerACQ, us-east-2 (same region as production).
- Schema loaded from `supabase/migrations/`: the baseline in 3 parts, then the follow-ups through 20261214194857.
  The Jim Butler-only `brake_plus_turn_on` update was skipped; it targets stores that don't exist here.
- `supabase/tests/schema-fingerprint.sql` on the demo DB matches `supabase/schema-fingerprint.json` on all 13 kinds.
- Security advisor: the same intentional findings as production, nothing new.
- No data and no users yet.

## Open questions
None right now.
