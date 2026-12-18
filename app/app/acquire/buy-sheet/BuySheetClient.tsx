"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { storeShortNames } from "@/lib/store-names";
import { StoreFilter } from "@/components/ui/StoreFilter";
import {
  buildLists,
  canRecommend,
  daysOfSupply,
  scoreSegment,
  sisterMatches,
  type BuySort,
} from "@/lib/buy-sheet/compute";
import type { BuySheetStoreData, ScoredSegment } from "@/lib/buy-sheet/types";
import {
  groupDefaultForStore,
  type ScoreSettingsBundle,
  type StoreScoreSettings,
} from "@/lib/score-settings/settings";
import { BuyItem, SegmentTable, SellItem } from "./BuySheetItems";
import ScoreSettingsPanel from "../../score-settings/ScoreSettingsPanel";

type Props = {
  stores: BuySheetStoreData[];
  settings: ScoreSettingsBundle;
  initialStoreId: string | null;
  canEditSettings: boolean;
  /** Sweet spots learned from every store in the group. */
  pooled: boolean;
  /** DealerACQ staff: show the link to the backtest. */
  showBacktest?: boolean;
  /** The user can open Profit Center, so "See deals" links work for them. */
  canOpenDeals: boolean;
};

function longDate(iso: string): string {
  return new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);

export default function BuySheetClient({
  stores,
  settings,
  initialStoreId,
  canEditSettings,
  pooled,
  canOpenDeals,
  showBacktest = false,
}: Props) {
  const [storeId, setStoreId] = useState(initialStoreId);
  const [tab, setTab] = useState<"buy" | "sell">("buy");
  const [sort, setSort] = useState<BuySort>("score");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [saved, setSaved] = useState(settings.byStore);
  /** Slider changes not saved yet, per store. */
  const [drafts, setDrafts] = useState<Record<string, StoreScoreSettings>>({});

  const groupDefault = useMemo(
    () => groupDefaultForStore(settings.group),
    [settings.group]
  );
  const store = stores.find((s) => s.storeId === storeId) ?? null;
  // Short store names ("Jim Butler Centralia" → "Centralia").
  const shortNames = useMemo(
    () => storeShortNames(stores.map((s) => s.storeName)),
    [stores]
  );
  const storeCardLabel = (name: string) => shortNames.get(name.trim()) ?? name;
  const current =
    (storeId && (drafts[storeId] ?? saved[storeId])) || groupDefault;

  const lists = useMemo(
    () =>
      buildLists(
        (store?.segments ?? []).map((g) => scoreSegment(g, current)),
        sort
      ),
    [store, current, sort]
  );
  const sisters = useMemo(
    () =>
      sisterMatches(
        stores,
        storeId ?? "",
        (id) => drafts[id] ?? saved[id] ?? groupDefault
      ),
    [stores, storeId, drafts, saved, groupDefault]
  );

  // Keep the link shareable without reloading the page's data. Saving settings refreshes
  // the page and drops the store from the link, so this runs again on new settings.
  useEffect(() => {
    if (!storeId) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("store") === storeId) return;
    url.searchParams.set("store", storeId);
    window.history.replaceState(window.history.state, "", url);
  }, [storeId, settings]);

  if (!store || !storeId) {
    return (
      <div className="pc-command">
        <p className="pc-kicker">Acquire</p>
        <h1 className="pc-title">Buy Sheet</h1>
        <p className="pc-meta">You don&apos;t have access to a store yet.</p>
      </div>
    );
  }

  const label = storeCardLabel(store.storeName);
  const usable = canRecommend(store.status);
  const supply = daysOfSupply(store.lotCount, store.dailySales);
  const matches =
    lists.buy.filter((g) => sisters.extra.has(g.key)).length +
    lists.sell.filter((g) => sisters.needs.has(g.key)).length;
  const otherStores = stores.filter(
    (s) => s.storeId !== storeId && canRecommend(s.status)
  );

  function setDraft(next: StoreScoreSettings | null) {
    setDrafts((prev) => {
      const copy = { ...prev };
      if (next) copy[storeId!] = next;
      else delete copy[storeId!];
      return copy;
    });
  }

  function onSaved(id: string, next: StoreScoreSettings | null) {
    setSaved((prev) => {
      const copy = { ...prev };
      if (next) copy[id] = next;
      else delete copy[id];
      return copy;
    });
    setDrafts((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  }

  const item = (g: ScoredSegment) => ({
    g,
    daysSupply: current.daysSupply,
  });

  const links = canOpenDeals
    ? {
        // Pooled scores come from every store, so their deals should too.
        storeId: pooled ? null : storeId,
        department: store.dealsDepartment,
        currentYear: new Date().getFullYear(),
      }
    : null;

  return (
    <div className="pc-command bs">
      <header className="pc-head bs-head">
        <div className="min-w-0">
          <p className="pc-kicker">Acquire</p>
          <h1 className="pc-title">Buy Sheet</h1>
          {stores.length > 1 ? (
            <p className="pc-meta">
              {label}
              {pooled ? " · scored on all stores' sales" : ""}
            </p>
          ) : null}
          <p className="bs-sub">
            Cars that score well at this store and that you&apos;re short on, next to
            the cars you have too many of.
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap items-end gap-2">
          {stores.length > 1 ? (
            <StoreFilter
              hideAll
              stores={stores.map((s) => ({ id: s.storeId, name: s.storeName }))}
              value={storeId}
              onChange={setStoreId}
            />
          ) : null}
          {stores.length > 1 ? (
            <Link
              className={cn("pc-pill", pooled && "is-active")}
              aria-pressed={pooled}
              href={`?store=${storeId}${pooled ? "" : "&pool=1"}`}
              title="Sweet spots learn from the sales of every store in your group, not just this one. Need and stock stay this store's own."
            >
              {pooled ? "Using all stores' sales" : "Use all stores' sales"}
            </Link>
          ) : null}
          {canEditSettings && usable ? (
            <button
              type="button"
              className="pc-pill bs-settings-btn"
              aria-expanded={settingsOpen}
              aria-controls="bs-settings"
              onClick={() => setSettingsOpen((o) => !o)}
            >
              Score settings{drafts[storeId] ? " (not saved)" : ""}
            </button>
          ) : null}
        </div>
      </header>

      {!usable ? (
        <UnusableStore store={store} label={label} />
      ) : (
        <>
          {store.status.kind === "aging" ? (
            <p className="bs-note">
              {label}&apos;s latest inventory upload is {store.status.daysOld} days old.
              Cars bought or sold since {longDate(store.snapshotDate!)} may be missing
              here.
            </p>
          ) : null}

          {settingsOpen && canEditSettings ? (
            <ScoreSettingsPanel
              key={storeId}
              page="buy-sheet"
              hasBuySheet
              storeId={storeId}
              storeLabel={label}
              value={current}
              groupDefault={groupDefault}
              hasOwn={Boolean(saved[storeId])}
              dirty={Boolean(drafts[storeId])}
              onChange={setDraft}
              onSaved={onSaved}
            />
          ) : null}

          <dl className="bs-sum">
            <div>
              <dd className="is-good">{lists.carsToBuy}</dd>
              <dt>
                {plural(lists.carsToBuy, "car")} to buy, {lists.buy.length}{" "}
                {plural(lists.buy.length, "type")}
              </dt>
            </div>
            <div>
              <dd className="is-bad">{lists.carsToSell}</dd>
              <dt>
                {plural(lists.carsToSell, "car")} to sell down, {lists.sell.length}{" "}
                {plural(lists.sell.length, "type")}
              </dt>
            </div>
            <div>
              <dd
                className={cn(
                  supply != null && supply > current.daysSupply * 1.15 && "is-warn"
                )}
              >
                {supply == null ? "—" : `${supply} days`}
              </dd>
              <dt>supply on the lot, target {current.daysSupply}</dt>
            </div>
            {otherStores.length > 0 ? (
              <div>
                <dd>{matches}</dd>
                <dt>
                  {plural(matches, "match", "matches")} with{" "}
                  {otherStores.length === 1
                    ? storeCardLabel(otherStores[0]!.storeName)
                    : "your other stores"}
                </dt>
              </div>
            ) : null}
          </dl>

          <div className="bs-tabs" role="group" aria-label="List">
            <button
              type="button"
              className={cn("pc-pill", tab === "buy" && "is-active")}
              aria-pressed={tab === "buy"}
              onClick={() => setTab("buy")}
            >
              Buy {lists.carsToBuy}
            </button>
            <button
              type="button"
              className={cn("pc-pill", tab === "sell" && "is-active")}
              aria-pressed={tab === "sell"}
              onClick={() => setTab("sell")}
            >
              Sell down {lists.carsToSell}
            </button>
          </div>

          <div className="bs-cols">
            <section className={cn(tab !== "buy" && "is-off")} aria-labelledby="bs-buy">
              <div className="bs-sechead">
                <h2 id="bs-buy">Buy</h2>
                <div className="bs-sort" role="group" aria-label="Sort by">
                  <button
                    type="button"
                    aria-pressed={sort === "score"}
                    onClick={() => setSort("score")}
                  >
                    Best score
                  </button>
                  <button
                    type="button"
                    aria-pressed={sort === "gross"}
                    onClick={() => setSort("gross")}
                  >
                    Most gross
                  </button>
                </div>
              </div>
              <p className="bs-lead">
                Scores {current.scoreLine} or better and short for a{" "}
                {current.daysSupply}-day supply.
              </p>
              <div className="bs-list">
                {lists.buy.length ? (
                  lists.buy.map((g) => (
                    <BuyItem
                      key={`${storeId}|${g.key}`}
                      {...item(g)}
                      extras={sisters.extra.get(g.key) ?? []}
                      links={links}
                      stockStoreId={storeId}
                    />
                  ))
                ) : (
                  <p className="bs-empty">
                    Nothing to buy with these settings.
                    {canEditSettings
                      ? " Lower the score line or raise the days of supply to see more."
                      : ""}
                  </p>
                )}
              </div>
              {lists.covered.length ? (
                <details className="bs-more">
                  <summary>Good cars, already covered ({lists.covered.length})</summary>
                  <div>
                    <p>These pass your score, but you have enough. Pass on them for now.</p>
                    <SegmentTable rows={lists.covered} />
                  </div>
                </details>
              ) : null}
              {lists.belowLine.length ? (
                <details className="bs-more">
                  <summary>
                    Short, but below your score line ({lists.belowLine.length})
                  </summary>
                  <div>
                    <p>
                      You sell these and are low, but they don&apos;t meet this
                      store&apos;s standard.
                    </p>
                    <SegmentTable rows={lists.belowLine} />
                  </div>
                </details>
              ) : null}
            </section>

            <section className={cn(tab !== "sell" && "is-off")} aria-labelledby="bs-sell">
              <div className="bs-sechead">
                <h2 id="bs-sell">Sell down</h2>
              </div>
              <p className="bs-lead">
                More on the lot than a {current.daysSupply}-day supply. Most extra cars
                first.
              </p>
              <div className="bs-list">
                {lists.sell.length ? (
                  lists.sell.map((g) => (
                    <SellItem
                      key={`${storeId}|${g.key}`}
                      {...item(g)}
                      needs={sisters.needs.get(g.key) ?? []}
                      links={links}
                      stockStoreId={storeId}
                    />
                  ))
                ) : (
                  <p className="bs-empty">Nothing is overstocked with these settings.</p>
                )}
              </div>
            </section>
          </div>

          <p className="bs-foot">
            Inventory from the {longDate(store.snapshotDate!)} upload. Sales are closed
            pre-owned deals from the last 12 months. Cars with a pending deal and
            wholesale cars are not counted as stock. Cars bought in Acquire and still on
            the way are.
          </p>
          <p className="bs-foot">
            Each line is one model by age (2 years old or newer, 3–5, 6–9, 10+), cut
            again where the model was redesigned. Each line is split into rows of model
            years and miles that never overlap: a year or mileage band with 8 or more
            sales gets its own row, thinner ones share a row. Each row is scored on its
            own sales, and the best one is the sweet spot. The line&apos;s need is shared
            out by each row&apos;s sales pace, and only rows that score at or above your line
            get a buy.{" "}
            {pooled
              ? "Sweet spots are using every store's sales right now. Need and stock are still this store's own."
              : "Sweet spots use this store's sales only."}
          </p>
          {showBacktest ? (
            <p className="bs-foot">
              <Link className="bs-link" href="/app/acquire/buy-sheet/backtest">
                Backtest (DealerACQ staff only)
              </Link>
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}

function UnusableStore({ store, label }: { store: BuySheetStoreData; label: string }) {
  const s = store.status;
  return (
    <div className="pc-panel bs-blocked">
      {s.kind === "no_history" ? (
        <>
          <h2>Not enough sales to recommend from yet</h2>
          <p>
            {label} needs at least 10 closed pre-owned deals in the last 90 days. Once the
            sales registry has them, the Buy Sheet fills in by itself.
          </p>
        </>
      ) : (
        <>
          <h2>
            {s.kind === "no_upload"
              ? `${label} has no inventory upload yet`
              : `${label}'s inventory is out of date`}
          </h2>
          <p>
            {s.kind === "stale"
              ? `The latest upload is from ${longDate(store.snapshotDate!)}, ${s.daysOld} days ago. That's too old to say what to buy or sell.`
              : "The Buy Sheet compares what you sell with what's on the lot, so it needs both."}{" "}
            Upload current inventory in{" "}
            <Link href="/app/inventory-command" className="pc-link">
              Inventory Command
            </Link>{" "}
            and the Buy Sheet fills in by itself.
          </p>
        </>
      )}
    </div>
  );
}
