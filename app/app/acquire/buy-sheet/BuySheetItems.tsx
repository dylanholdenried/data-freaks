"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { storeCardLabel } from "@/lib/acquire/store-labels";
import type { SisterMatch } from "@/lib/buy-sheet/compute";
import { cohortDealsHref, lineDealsHref, stockHref } from "@/lib/buy-sheet/links";
import { milesRangeLabel } from "@/lib/buy-sheet/milesBands";
import {
  yearRangeLabel,
  type PocketRange,
  type ScoredPocket,
  type ScoredSegment,
  type ScorePart,
} from "@/lib/buy-sheet/types";

/** Where "See deals" links point. Null when the user can't open Profit Center. */
export type DealsLinkContext = {
  storeId: string | null;
  department: string | null;
  currentYear: number;
} | null;

/** "2025, 60k–90k miles" or "2022–2023, any miles". */
export function rowLabel(r: PocketRange): string {
  const years = r.yearFrom === r.yearTo ? String(r.yearFrom) : `${r.yearFrom}–${r.yearTo}`;
  const m = milesRangeLabel(r.milesFrom, r.milesTo);
  return `${years}, ${m === "Any miles" ? "any miles" : `${m} miles`}`;
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "Limited 14, Trailhawk 3 · Dylan Purchase 13": what the row's sales mostly were. */
function rowMix(r: ScoredPocket): string {
  const trims = r.topTrims
    .slice(0, 2)
    .map((t) => `${t.trim} ${t.count}`)
    .join(", ");
  const sources = r.topSources
    .slice(0, 2)
    .map((s) => `${s.source} ${s.count}`)
    .join(", ");
  return [trims, sources].filter(Boolean).join(" · ");
}

function RowTable({
  g,
  links,
  stockStoreId,
  showBuy,
}: {
  g: ScoredSegment;
  links: DealsLinkContext;
  stockStoreId: string;
  showBuy: boolean;
}) {
  if (!g.rows.length) return null;
  const pooled = g.pooled;
  return (
    <>
      <div className="bs-tw bs-pockets">
        <table>
          <thead>
            <tr>
              <th>Year &amp; miles</th>
              <th className="num">Sold</th>
              <th className="num">In stock</th>
              <th className="num">Gross</th>
              <th className="num">Days</th>
              <th className="num">Pay up to</th>
              <th className="num">Score</th>
              <th className="num">{showBuy ? "Buy" : "Extra"}</th>
              {links ? <th /> : null}
            </tr>
          </thead>
          <tbody>
            {g.rows.map((r) => {
              const best = g.sweetSpot === r;
              const mix = rowMix(r);
              return (
                <tr
                  key={`${r.yearFrom}-${r.yearTo}-${r.milesFrom}-${r.milesTo}`}
                  className={cn(best && "is-best", r.buy > 0 && "is-buy")}
                >
                  <td>
                    {rowLabel(r)}
                    {best ? <span className="bs-row-tag">Sweet spot</span> : null}
                    {mix ? <div className="bs-row-mix">{mix}</div> : null}
                  </td>
                  <td className="num">
                    {r.sold}
                    {pooled && r.count !== r.sold ? (
                      <div className="bs-row-mix">group {r.count}</div>
                    ) : null}
                  </td>
                  <td className="num">
                    {r.stock.length ? (
                      <Link
                        className="bs-link"
                        href={stockHref(
                          stockStoreId,
                          `${g.name}, ${rowLabel(r)}`,
                          r.stock
                        )}
                      >
                        {r.stock.length}
                      </Link>
                    ) : (
                      0
                    )}
                    {r.incoming ? (
                      <div className="bs-row-mix">+{r.incoming} coming</div>
                    ) : null}
                  </td>
                  <td className="num">{r.count ? money(r.avgTotal) : "—"}</td>
                  <td className="num">
                    {r.avgAge == null ? "—" : Math.round(r.avgAge)}
                  </td>
                  <td className="num">{money(r.payUpTo)}</td>
                  <td
                    className="num"
                    title={r.score == null ? "Too few sales to score" : undefined}
                  >
                    {r.score ?? "—"}
                  </td>
                  <td className="num">
                    {showBuy && r.buy > 0 ? (
                      <b>{r.buy}</b>
                    ) : r.over > 0 ? (
                      <span className="bs-row-over">{r.over} extra</span>
                    ) : (
                      "—"
                    )}
                  </td>
                  {links ? (
                    <td>
                      {r.count ? (
                        <Link className="bs-link" href={cohortDealsHref(g, r, links)}>
                          See deals
                        </Link>
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="bs-note-small">
        Every sale and every car in stock counts in one row only.{" "}
        {pooled ? "Gross, days, pay up to and score use every store's sales. " : ""}
        Pay up to is the middle all-in cost of the cars sold in that row (sale price
        minus front gross): a guide for appraisals, not a promise. A row needs your store&apos;s minimum number of sales to get a score, and
        only rows that score at or above your line get a buy.
      </p>
    </>
  );
}

function money(v: number | null): string {
  if (v == null) return "—";
  return `${v < 0 ? "-" : ""}$${Math.abs(Math.round(v)).toLocaleString("en-US")}`;
}

function miles(v: number | null): string {
  return v == null ? "—" : v < 1000 ? String(v) : `${Math.round(v / 1000)}k`;
}

function partValue(p: ScorePart): string {
  if (p.value == null) return "No data";
  if (p.kind === "money") return money(p.value);
  return p.kind === "days" ? `${Math.round(p.value)} days` : `${Math.round(p.value)}%`;
}

type Tag = { text: string; tone?: "warn" | "store" | "up" };

function Item({
  g,
  kind,
  tags,
  children,
}: {
  g: ScoredSegment;
  kind: "buy" | "sell";
  tags: Tag[];
  children: ReactNode;
}) {
  // Buying is about the sweet spot. Selling down is about the whole line on the lot.
  const spot = kind === "buy" ? g.sweetSpot : null;
  const score = kind === "buy" ? g.score : g.lineScore;
  const pass = kind === "buy" ? g.pass : g.linePass;
  const parts = kind === "buy" ? g.parts : g.lineParts;
  return (
    <details className="bs-item">
      <summary>
        <div className={cn("bs-qty", kind === "sell" && "is-sell")}>
          <b>{kind === "buy" ? g.buy : g.over}</b>
          {kind === "buy" ? "buy" : "extra"}
        </div>
        <div className="bs-what">
          <div className="bs-name">{g.name}</div>
          <div className="bs-line">
            {yearRangeLabel(g.years)} · have {g.have}, need {g.need}
          </div>
          {spot ? (
            <>
              <div className="bs-line bs-spot">
                Sweet spot: <b>{rowLabel(spot)}</b>
              </div>
              <div className="bs-line">
                {money(spot.avgTotal)} gross ·{" "}
                {spot.avgAge == null ? "—" : Math.round(spot.avgAge)} days to sell ·{" "}
                {plural(spot.count, "sale")}
              </div>
            </>
          ) : (
            <div className="bs-line">
              {g.sold365
                ? `${money(g.avgTotal)} gross · ${
                    g.avgAge == null ? "—" : Math.round(g.avgAge)
                  } days to sell`
                : "No sales in 12 months"}
            </div>
          )}
          {tags.length ? (
            <div className="bs-tags">
              {tags.map((t) => (
                <span key={t.text} className={cn("bs-tag", t.tone && `is-${t.tone}`)}>
                  {t.text}
                </span>
              ))}
            </div>
          ) : null}
        </div>
        <div className="bs-score">
          <b className={cn(score != null && (pass ? "is-good" : "is-warn"))}>
            {score ?? "—"}
          </b>
          <span>score</span>
        </div>
      </summary>
      <div className="bs-body">
        {children}
        {score != null ? (
          <div className="bs-bars">
            {parts
              .filter((p) => p.weight > 0)
              .map((p) => (
                <div key={p.label} className="bs-bar">
                  <span>{p.label}</span>
                  <i>
                    <u style={{ width: `${Math.round(p.score * 100)}%` }} />
                  </i>
                  <span>{partValue(p)}</span>
                </div>
              ))}
          </div>
        ) : null}
      </div>
    </details>
  );
}

export function BuyItem({
  g,
  daysSupply,
  extras,
  links,
  stockStoreId,
}: {
  g: ScoredSegment;
  daysSupply: number;
  extras: SisterMatch[];
  links: DealsLinkContext;
  stockStoreId: string;
}) {
  const tags: Tag[] = extras.slice(0, 2).map((x) => ({
    text: `${storeCardLabel(x.storeName)} has ${x.count} extra`,
    tone: "store",
  }));
  if (g.slowing) tags.push({ text: "Slowing down", tone: "warn" });
  if (g.pickingUp) tags.push({ text: "Picking up", tone: "up" });
  if (g.sold365 < 8) tags.push({ text: `Only ${g.sold365} sold` });

  const why = [
    `You sold ${g.sold365} in the last 12 months (${g.sold30} in the last 30 days) at ${money(
      g.avgTotal
    )} average total gross.`,
  ];
  if (g.adjusted) {
    const every = Math.max(1, Math.round(g.inStockDays / g.sold180));
    why.push(
      `You had one in stock only ${g.inStockDays} of the last ${g.inStockWindow} days and sold ${g.sold180} in that time, about one every ${
        every === 1 ? "day" : `${every} days`
      }.`
    );
  }
  why.push(`A ${daysSupply}-day supply is ${g.need}.`);
  why.push(
    `You have ${g.have || "none"}${
      g.incoming ? `, counting ${g.incoming} on the way` : ""
    }.`
  );
  if (g.slowing) {
    why.push(
      "Sales have slowed lately, so the number is already trimmed. Buy in steps."
    );
  }
  if (extras[0]) {
    why.push(
      `Check ${storeCardLabel(extras[0].storeName)} before you buy: it has ${
        extras[0].count
      } more than it needs.`
    );
  }

  const spot = g.sweetSpot;
  const buyRows = g.rows.filter((r) => r.buy > 0);
  const extraRows = g.rows.filter((r) => r.over > 0);

  return (
    <Item g={g} kind="buy" tags={tags}>
      {spot ? (
        <p className="bs-spot-why">
          <b>Sweet spot: {rowLabel(spot)}.</b> It scores {spot.score}, the best row
          here, on {plural(spot.count, "sale")} of exactly that
          {spot.stores > 1 ? ` across ${spot.stores} stores` : ""}.{" "}
          {g.lineScore != null
            ? `All ${g.name} ${yearRangeLabel(g.years)} together score ${g.lineScore}.`
            : ""}
          {buyRows.length ? (
            <>
              {" "}
              Buy{" "}
              {buyRows
                .map((r) => `${r.buy} × ${rowLabel(r)}`)
                .join(", ")}
              .
            </>
          ) : null}
          {extraRows.length
            ? ` You have extra ${extraRows.map((r) => rowLabel(r)).join(" and ")}, so don't buy more of those.`
            : ""}
        </p>
      ) : (
        <p className="bs-spot-why">
          No year and mileage has enough sales to score on its own yet, so this is
          scored on every {g.name} {yearRangeLabel(g.years)} sale.
        </p>
      )}
      <p>{why.join(" ")}</p>
      <RowTable g={g} links={links} stockStoreId={stockStoreId} showBuy />
      {links ? (
        <p className="bs-links">
          <Link
            className="bs-link"
            href={lineDealsHref(g, links, links.currentYear)}
          >
            See every {g.name} {yearRangeLabel(g.years)} deal
          </Link>{" "}
          and change the years, miles, trims or sources yourself.
        </p>
      ) : null}
      {g.redesign ? (
        <p className="bs-note-small">
          These years are one body style: the line is cut where the {g.model} was
          redesigned.
        </p>
      ) : null}
      <dl className="bs-facts">
        {g.adjusted ? (
          <>
            <dt>Need before adjusting</dt>
            <dd>{g.paceNeed}, from sales pace alone</dd>
          </>
        ) : null}
        <dt>In stock</dt>
        <dd>
          {g.inStockDays} of the last {g.inStockWindow} days
        </dd>
        {g.priceRange ? (
          <>
            <dt>Usual sale price</dt>
            <dd>
              {money(g.priceRange[0])} – {money(g.priceRange[1])}
            </dd>
          </>
        ) : null}
        {g.milesRange ? (
          <>
            <dt>Usual miles</dt>
            <dd>
              {miles(g.milesRange[0])} – {miles(g.milesRange[1])}
            </dd>
          </>
        ) : null}
        {g.topTrims.length ? (
          <>
            <dt>Top trims sold</dt>
            <dd>{g.topTrims.map((t) => `${t.trim} (${t.count})`).join(", ")}</dd>
          </>
        ) : null}
      </dl>
    </Item>
  );
}

export function SellItem({
  g,
  daysSupply,
  needs,
  links,
  stockStoreId,
}: {
  g: ScoredSegment;
  daysSupply: number;
  needs: SisterMatch[];
  links: DealsLinkContext;
  stockStoreId: string;
}) {
  const aged = g.units.filter((u) => (u.age ?? 0) > 60).length;
  const tags: Tag[] = needs.slice(0, 2).map((x) => ({
    text: `${storeCardLabel(x.storeName)} needs ${x.count}`,
    tone: "store",
  }));
  if (g.slowing) tags.push({ text: "Slowing down", tone: "warn" });
  if (aged) tags.push({ text: `${aged} over 60 days`, tone: "warn" });

  const why = [
    `You have ${g.have}${
      g.incoming ? `, counting ${g.incoming} on the way,` : ""
    } and need about ${g.need} for ${daysSupply} days.`,
    g.lineScore == null
      ? "There is too little sales history here to score it."
      : g.linePass
        ? "It scores well here. You just have too many, so sell the oldest first and stop buying for now."
        : "It also scores below your line, so move these and do not replace them.",
  ];
  if (needs[0]) {
    why.push(
      `${storeCardLabel(needs[0].storeName)} is short ${needs[0].count} and scores it ${
        needs[0].score
      }, so a transfer may beat a price cut.`
    );
  }

  const sellFirst = g.units.slice(0, g.over);

  return (
    <Item g={g} kind="sell" tags={tags}>
      <p>{why.join(" ")}</p>
      {sellFirst.length ? (
        <div className="bs-tw">
          <table>
            <thead>
              <tr>
                <th>Sell first</th>
                <th>Vehicle</th>
                <th className="num">Age</th>
                <th className="num">Miles</th>
                <th className="num">Price</th>
              </tr>
            </thead>
            <tbody>
              {sellFirst.map((u, i) => (
                <tr key={`${u.stk}-${i}`}>
                  <td>{u.stk}</td>
                  <td>{[u.year, u.trim].filter(Boolean).join(" ")}</td>
                  <td className="num">{u.age == null ? "—" : `${u.age}d`}</td>
                  <td className="num">{miles(u.odometer)}</td>
                  <td className="num">{u.price ? money(u.price) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <RowTable g={g} links={links} stockStoreId={stockStoreId} showBuy={false} />
    </Item>
  );
}

export function SegmentTable({ rows }: { rows: ScoredSegment[] }) {
  return (
    <div className="bs-tw">
      <table>
        <thead>
          <tr>
            <th>Car</th>
            <th>Sweet spot</th>
            <th className="num">Score</th>
            <th className="num">Have</th>
            <th className="num">Need</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((g) => (
            <tr key={g.key}>
              <td>
                {g.name}, {yearRangeLabel(g.years)}
              </td>
              <td>{g.sweetSpot ? rowLabel(g.sweetSpot) : "—"}</td>
              <td className="num">{g.score}</td>
              <td className="num">{g.have}</td>
              <td className="num">{g.need}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
