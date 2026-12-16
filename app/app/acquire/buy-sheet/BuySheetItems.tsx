"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { storeCardLabel } from "@/lib/acquire/store-labels";
import type { SisterMatch } from "@/lib/buy-sheet/compute";
import { cohortDealsHref, lineDealsHref } from "@/lib/buy-sheet/links";
import { MILES_BANDS, milesBandIndex, milesRangeLabel } from "@/lib/buy-sheet/milesBands";
import {
  yearRangeLabel,
  type CellCohort,
  type ScoredCell,
  type ScoredSegment,
  type ScorePart,
} from "@/lib/buy-sheet/types";

/** Where "See deals" links point. Null when the user can't open Profit Center. */
export type DealsLinkContext = {
  storeId: string | null;
  department: string | null;
  currentYear: number;
} | null;

function pocketLabel(c: { year: number; miles: number }): string {
  return `${c.year}, ${MILES_BANDS[c.miles]!.label} miles`;
}

function cohortLabel(c: CellCohort): string {
  const years = c.yearFrom === c.yearTo ? String(c.yearFrom) : `${c.yearFrom}–${c.yearTo}`;
  return `${years}, ${milesRangeLabel(c.milesFrom, c.milesTo).toLowerCase()}`;
}

/** What the sweet-spot score stands on, in a sentence. */
function basedOn(c: ScoredCell): string {
  const own = `${c.exact} ${c.exact === 1 ? "sale" : "sales"} of exactly that`;
  const stores = c.cohort.stores > 1 ? ` across ${c.cohort.stores} stores` : "";
  if (c.cohort.count === c.exact) return `${own}${stores}.`;
  return `${c.cohort.count} sales${stores}: ${own}, plus nearby ${cohortLabel(c.cohort)} to have enough to judge.`;
}

function PocketTable({
  g,
  links,
}: {
  g: ScoredSegment;
  links: DealsLinkContext;
}) {
  const rows = g.rankedCells.slice(0, 6);
  if (!rows.length) return null;
  return (
    <div className="bs-tw bs-pockets">
      <table>
        <thead>
          <tr>
            <th>Year &amp; miles</th>
            <th className="num">Own sales</th>
            <th>Scored on</th>
            <th className="num">Gross</th>
            <th className="num">Days</th>
            <th className="num">Score</th>
            {links ? <th /> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((c, i) => (
            <tr key={`${c.year}-${c.miles}`} className={cn(i === 0 && "is-best")}>
              <td>{pocketLabel(c)}</td>
              <td className="num">{c.exact}</td>
              <td>
                {c.cohort.count} sales
                {c.cohort.count > c.exact ? ` (${cohortLabel(c.cohort)})` : ""}
              </td>
              <td className="num">{money(c.cohort.avgTotal)}</td>
              <td className="num">
                {c.cohort.avgAge == null ? "—" : Math.round(c.cohort.avgAge)}
              </td>
              <td className="num">{c.score}</td>
              {links ? (
                <td>
                  <Link className="bs-link" href={cohortDealsHref(g, c.cohort, links)}>
                    See deals
                  </Link>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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
                Sweet spot: <b>{pocketLabel(spot)}</b>
              </div>
              <div className="bs-line">
                {money(spot.cohort.avgTotal)} gross ·{" "}
                {spot.cohort.avgAge == null ? "—" : Math.round(spot.cohort.avgAge)} days to
                sell · {spot.cohort.count} sales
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
}: {
  g: ScoredSegment;
  daysSupply: number;
  extras: SisterMatch[];
  links: DealsLinkContext;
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
  const inSpot = spot
    ? g.units.filter((u) => u.year === spot.year && milesBandIndex(u.odometer) === spot.miles)
        .length
    : 0;

  return (
    <Item g={g} kind="buy" tags={tags}>
      {spot ? (
        <p className="bs-spot-why">
          <b>Buy {pocketLabel(spot)}.</b> It scores {spot.score}, the best year and
          mileage here, on {basedOn(spot)}{" "}
          {g.lineScore != null
            ? `All ${g.name} ${yearRangeLabel(g.years)} together score ${g.lineScore}.`
            : ""}
          {g.have
            ? ` ${inSpot} of the ${g.have} you have ${inSpot === 1 ? "is" : "are"} in the sweet spot.`
            : ""}
        </p>
      ) : (
        <p className="bs-spot-why">
          No single year and mileage has enough sales to stand out yet, so this is scored
          on every {g.name} {yearRangeLabel(g.years)} sale.
        </p>
      )}
      <p>{why.join(" ")}</p>
      <PocketTable g={g} links={links} />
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
}: {
  g: ScoredSegment;
  daysSupply: number;
  needs: SisterMatch[];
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
              <td>{g.sweetSpot ? pocketLabel(g.sweetSpot) : "—"}</td>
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
