"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { storeCardLabel } from "@/lib/acquire/store-labels";
import type { SisterMatch } from "@/lib/buy-sheet/compute";
import {
  YEAR_BAND_LABELS,
  type ScoredSegment,
  type ScorePart,
} from "@/lib/buy-sheet/types";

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
            {YEAR_BAND_LABELS[g.band]} · have {g.have}, need {g.need}
          </div>
          <div className="bs-line">
            {g.sold365
              ? `${money(g.avgTotal)} gross · ${
                  g.avgAge == null ? "—" : Math.round(g.avgAge)
                } days to sell`
              : "No sales in 12 months"}
          </div>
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
          <b className={cn(g.score != null && (g.pass ? "is-good" : "is-warn"))}>
            {g.score ?? "—"}
          </b>
          <span>score</span>
        </div>
      </summary>
      <div className="bs-body">
        {children}
        {g.score != null ? (
          <div className="bs-bars">
            {g.parts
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
}: {
  g: ScoredSegment;
  daysSupply: number;
  extras: SisterMatch[];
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

  return (
    <Item g={g} kind="buy" tags={tags}>
      <p>{why.join(" ")}</p>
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
    g.score == null
      ? "There is too little sales history here to score it."
      : g.pass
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
            <th className="num">Score</th>
            <th className="num">Have</th>
            <th className="num">Need</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((g) => (
            <tr key={g.key}>
              <td>
                {g.name}, {YEAR_BAND_LABELS[g.band]}
              </td>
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
