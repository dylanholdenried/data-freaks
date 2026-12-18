/**
 * The demo simulator: plays Localhost Auto Group forward one day at a time for 12 months and
 * returns every row the demo database needs. Pure and deterministic (same seed + same "today" =
 * same data), so it can be tested without a database. The loader (scripts/demo/load.ts) writes it.
 *
 * The story: before DealerACQ (Acquire) was hired 6 months ago the stores filled the lot mostly from
 * the auction, their thinnest-margin source. Since then DealerACQ buys 15-20 cars a month per store:
 * extra cars on top of the usual buying, so volume goes up, and each one makes more than an auction
 * car (strong back end; trades at about Jim Butler's 30%) while selling a little slower than a trade-in (it has to ship).
 * The data also steers buying away from slow "dog" models.
 */
import { addDays, dayOfWeek, daysBetween, isWorkingDay, monthOf, MONTH_SEASONALITY, WEEKDAY_WEIGHT, yearOf } from "./calendar";
import {
  BUY_MIX_AFTER, BUY_MIX_BEFORE, COLOR_WEIGHTS, COLORS, GROUPS, NEW_LINEUPS, SOURCE_PROFILES, USED_MODELS, WMI,
  type ModelGroup, type UsedModel,
} from "./catalog";
import { ACQ_BUYERS, AUCTION_CONSIGNORS, AUCTION_HOUSES, FINANCE_MANAGERS, LAST_NAMES, SALESPEOPLE } from "./names";
import { clamp, Rng, roundTo } from "./rng";
import { ACQ_PREFIX, DEMO_GROUP_ID, STORES, USED_SOURCES, type StoreConfig, type UsedSource } from "./stores";
import type {
  AcqPurchaseRow, AcqStage, AcqStageEventRow, DealRow, DealSalespersonRow, Disp, FinanceType,
  NamedRow, SimResult, SnapshotFile, TradeRow,
} from "./types";
import { makeVin } from "./vin";

export const HISTORY_DAYS = 365;
export const ACQUIRE_DAYS = 183;
export const SNAPSHOT_DAYS = 120;
const WARMUP_DAYS = 120;
/** DealerACQ purchases per store in a full month. */
const ACQ_PER_MONTH: [number, number] = [16, 20];
/** How much larger each lot runs once DealerACQ's extra cars are coming in (reached after ~2 months). */
const ACQ_STOCK_LIFT = 0.03;
/** Tuning so the sold averages land on SOURCE_PROFILES (asking price minus markdowns and discounts). */
const FRONT_BUMP = 250;
/**
 * Per-source corrections, measured: each source buys its own mix of models (DealerACQ buys mostly
 * fast, strong ones), so without these its averages would drift off its SOURCE_PROFILES target.
 */
const TUNE: Record<UsedSource, { front: number; back: number; turn: number; trade: number }> = {
  "New Car Trade": { front: 260, back: -90, turn: 1, trade: 0 },
  "DealerACQ Purchase": { front: -100, back: -30, turn: 1.27, trade: 0 },
  "Used Car Trade": { front: -80, back: -70, turn: 1, trade: 0 },
  Auction: { front: 125, back: 0, turn: 0.97, trade: 0 },
  "Street Purchase": { front: 0, back: -80, turn: 0.95, trade: 0 },
  "Lease Return": { front: 0, back: -20, turn: 0.95, trade: 0 },
  "Internal Transfer": { front: 80, back: 50, turn: 1, trade: 0 },
};
/** Share of market value taken off in one markdown. */
const MARKDOWN_SHARE = 0.01;
const MEAN_WEEKDAY = WEEKDAY_WEIGHT.slice(1).reduce((a, b) => a + b, 0) / 6;

export type SimOptions = { today: string; seed?: number };

type PricePoint = { date: string; price: number };

type Car = {
  store: StoreConfig;
  stk: string;
  vin: string;
  year: number;
  make: string;
  model: string;
  trim: string;
  body: string;
  drive: string;
  color: string;
  odometer: number;
  group: ModelGroup;
  source: UsedSource;
  /** Day it was stocked in (first shows in the vAuto file the next morning). */
  inDate: string;
  /** Day its age counts from, when that is not inDate (DealerACQ cars: the day they were bought). */
  ageFrom?: string;
  exitDate?: string;
  exitType?: "sold" | "wholesale" | "arbitration";
  cost: number;
  market: number;
  mmr: number;
  jd: number;
  prices: PricePoint[];
  initialPom: number;
  disp: Disp;
  /** Retail or subprime: what the car was before any move to wholesale. */
  retailDisp: Disp;
  wholesaleFrom?: string;
  turnMean: number;
  /** Age at which a buyer turns up for this car (sooner if it gets marked down). */
  sellAge: number;
  photoDelay: number;
  photoCount: number;
  srpRate: number;
  vr: number;
  acq?: AcqPurchaseRow;
  forceWholesaleAge?: number;
};

type Person = { id: string; weight: number };
type Fi = { id: string; backMult: number };

function uuid(rng: Rng): string {
  const h = Array.from({ length: 32 }, () => "0123456789abcdef"[rng.int(0, 15)]);
  h[12] = "4";
  h[16] = "89ab"[rng.int(0, 3)];
  const s = h.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

/** A Central-time timestamp on the given day, between open and close. */
function stamp(rng: Rng, date: string, fromHour = 9, toHour = 19): string {
  const h = rng.int(fromHour, toHour - 1);
  const m = rng.int(0, 59);
  return new Date(`${date}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00-06:00`).toISOString();
}

function marketValue(m: { base: number }, year: number, odometer: number, onDate: string): number {
  const age = yearOf(onDate) - year + 0.5;
  const ageFactor = Math.pow(0.885, age - 3);
  const expectedMiles = Math.max(5000, age * 12500);
  const milesFactor = clamp(1 - ((odometer - expectedMiles) / expectedMiles) * 0.12, 0.72, 1.12);
  return roundTo(m.base * ageFactor * milesFactor, 25);
}

function priceOn(car: Car, date: string): number {
  let p = car.prices[0].price;
  for (const pt of car.prices) if (pt.date <= date) p = pt.price;
  return p;
}

function lastChangeOn(car: Car, date: string): string {
  let at = car.prices[0].date;
  for (const pt of car.prices) if (pt.date <= date) at = pt.date;
  return at;
}

/** Retail price ending in 95 (e.g. 28,995). */
function retailPrice(value: number): number {
  return Math.max(1995, roundTo(value, 100) - 5);
}

export function simulate(options: SimOptions): SimResult {
  const root = new Rng(options.seed ?? 20261215);
  const today = options.today;
  const start = addDays(today, -(HISTORY_DAYS - 1));
  const acqStart = addDays(today, -(ACQUIRE_DAYS - 1));
  const snapStart = addDays(today, -(SNAPSHOT_DAYS - 1));
  const simStart = addDays(start, -WARMUP_DAYS);

  const idRng = root.fork("ids");
  const result: SimResult = {
    today, start, acqStart,
    salespeople: [], financeManagers: [], sources: [], sourceDepartments: [], departmentMakes: [],
    goals: [], calendar: [], deals: [], trades: [], dealSalespeople: [], snapshots: [], invTags: [],
    acqBuyers: [], acqPurchases: [], acqStageEvents: [],
  };

  // ---- People, sources and settings -------------------------------------------------------
  const people = new Map<string, Person[]>();
  const fis = new Map<string, Fi[]>();
  for (const store of STORES) {
    const rng = root.fork(`people-${store.brand}`);
    const list: Person[] = SALESPEOPLE[store.brand].map((name, i) => {
      const row: NamedRow = { id: uuid(idRng), store_id: store.storeId, name, active: true, is_demo: true };
      result.salespeople.push(row);
      // Two stars, a solid middle, two who struggle.
      const weight = i === 0 ? 2.3 : i === 1 ? 1.9 : i >= SALESPEOPLE[store.brand].length - 2 ? 0.45 : rng.range(0.75, 1.25);
      return { id: row.id, weight };
    });
    people.set(store.storeId, list);
    fis.set(
      store.storeId,
      FINANCE_MANAGERS[store.brand].map((name, i) => {
        const row: NamedRow = { id: uuid(idRng), store_id: store.storeId, name, active: true, is_demo: true };
        result.financeManagers.push(row);
        return { id: row.id, backMult: [1.1, 0.97, 0.92][i] ?? 1 };
      })
    );
    for (const name of USED_SOURCES) {
      const row: NamedRow = { id: uuid(idRng), store_id: store.storeId, name, active: true, is_demo: true };
      result.sources.push(row);
      result.sourceDepartments.push({ acquisition_source_id: row.id, department_id: store.usedDeptId });
    }
    const factory: NamedRow = { id: uuid(idRng), store_id: store.storeId, name: "Factory", active: true, is_demo: true };
    result.sources.push(factory);
    result.sourceDepartments.push({ acquisition_source_id: factory.id, department_id: store.newDeptId });
    result.departmentMakes.push({ department_id: store.newDeptId, make: store.brand });
    for (let d = start; d <= addDays(today, 62); d = addDays(d, 1)) {
      result.calendar.push({ store_id: store.storeId, date: d, is_working_day: isWorkingDay(d), is_demo: true });
    }
  }
  const buyers = ACQ_BUYERS.map((name) => {
    const row = { id: uuid(idRng), dealer_group_id: DEMO_GROUP_ID, name, active: true as const };
    result.acqBuyers.push(row);
    return row;
  });

  // ---- Inventory state ----------------------------------------------------------------------
  const cars: Car[] = [];
  const onLot = new Map<string, Car[]>(STORES.map((s) => [s.storeId, []]));
  const seq = new Map<string, { used: number; tradeU: number; acq: number; newStk: number }>(
    STORES.map((s) => [s.storeId, { used: 1000, tradeU: s.newStockStart + 50000, acq: 1001, newStk: s.newStockStart }])
  );
  const carRng = root.fork("cars");

  function pickModel(rng: Rng, store: StoreConfig, group: ModelGroup): UsedModel {
    const options = USED_MODELS.filter((m) => m.group === group);
    return rng.weighted(options, options.map((m) => (m.make === store.brand ? 3 : 1)));
  }

  function pickGroup(rng: Rng, mix: Record<ModelGroup, number>): ModelGroup {
    const groups: ModelGroup[] = ["star", "solid", "weak", "dog"];
    return rng.weighted(groups, groups.map((g) => mix[g]));
  }

  /** Blend from the "before" to the "after" buying mix over the first 45 days of Acquire. */
  function buyMix(date: string): Record<ModelGroup, number> {
    const t = clamp(daysBetween(acqStart, date) / 45, 0, 1);
    return {
      star: BUY_MIX_BEFORE.star + (BUY_MIX_AFTER.star - BUY_MIX_BEFORE.star) * t,
      solid: BUY_MIX_BEFORE.solid + (BUY_MIX_AFTER.solid - BUY_MIX_BEFORE.solid) * t,
      weak: BUY_MIX_BEFORE.weak + (BUY_MIX_AFTER.weak - BUY_MIX_BEFORE.weak) * t,
      dog: BUY_MIX_BEFORE.dog + (BUY_MIX_AFTER.dog - BUY_MIX_BEFORE.dog) * t,
    };
  }

  type NewCarSpec = {
    store: StoreConfig;
    date: string;
    inDate: string;
    source: UsedSource;
    group?: ModelGroup;
    model?: UsedModel;
    year?: number;
    odometer?: number;
    stk: string;
    buyFactor: [number, number];
    ageFrom?: string;
  };

  function makeCar(spec: NewCarSpec): Car {
    const rng = carRng;
    const { store } = spec;
    const group = spec.group ?? spec.model?.group ?? "solid";
    const m = spec.model ?? pickModel(rng, store, group);
    const ageYears =
      spec.source === "Lease Return" ? 3 : spec.source === "DealerACQ Purchase" ? rng.weighted([1, 2, 3, 4, 5], [2, 4, 4, 3, 1]) : rng.weighted([1, 2, 3, 4, 5, 6, 7, 8], [2, 5, 6, 6, 5, 4, 2, 1]);
    const year = spec.year ?? yearOf(spec.date) - ageYears;
    const age = Math.max(0.6, yearOf(spec.date) - year + 0.4);
    const odometer = spec.odometer ?? roundTo(age * rng.range(9500, 16500), 1);
    const market = marketValue(m, year, odometer, spec.date);
    const mmr = roundTo(market * rng.range(0.84, 0.875), 25);
    const jd = roundTo(market * rng.range(0.8, 0.84), 25);
    const recon = rng.int(650, 1650);
    const cost = Math.round(mmr * rng.range(spec.buyFactor[0], spec.buyFactor[1]) + recon);
    const src = SOURCE_PROFILES[spec.source];
    const adj = GROUPS[group];
    // Days on the lot: the source's days to sell, less any days spent getting here (DealerACQ ships).
    const preLot = spec.ageFrom ? daysBetween(spec.ageFrom, spec.inDate) : 0;
    let turnMean = Math.max(6, src.turn * adj.turn * TUNE[spec.source].turn * rng.range(0.85, 1.15) - preLot);
    let frontTarget = src.front + adj.front + TUNE[spec.source].front + rng.normal(0, 350) + FRONT_BUMP;
    // Surprises inside models: late-model Tacomas under $35k fly; high-mile Tucsons sit.
    if (m.model === "Tacoma" && year >= yearOf(spec.date) - 5 && market < 35000) turnMean *= 0.75;
    if (m.model === "Tucson" && odometer > 80000) {
      turnMean *= 2.3;
      frontTarget -= 1800;
    }
    // Price in the markdowns this kind of car usually takes and the usual negotiation discount.
    const expectedCuts = { star: 0.8, solid: 2.6, weak: 4, dog: 5.5 }[group] * store.pricingDiscipline;
    const markdownAllowance = expectedCuts * MARKDOWN_SHARE * market;
    // Nobody asks much over market: cheap cars with big recon just make less.
    const price = retailPrice(Math.min(cost + frontTarget + markdownAllowance + 0.015 * market, market * 1.08));
    const lowEnd = price < 16000 || odometer > 110000;
    const lax = 1 - store.pricingDiscipline;
    return {
      store, stk: spec.stk, vin: makeVin(rng, WMI[m.make] ?? "1FM", year), year, make: m.make, model: m.model,
      trim: rng.pick(m.trims), body: m.body, drive: rng.pick(m.drive),
      color: rng.weighted(COLORS, COLOR_WEIGHTS), odometer, group, source: spec.source, inDate: spec.inDate, ageFrom: spec.ageFrom,
      cost, market, mmr, jd, prices: [{ date: spec.inDate, price }], initialPom: (price / market) * 100,
      disp: lowEnd && rng.chance(0.8) ? "subprime" : "retail", retailDisp: "retail", turnMean,
      sellAge: Math.max(2, rng.normal(turnMean, turnMean * 0.32)),
      photoDelay: rng.int(2, 3) + Math.round(rng.range(0, 7) * lax),
      photoCount: rng.chance(0.05 + lax * 0.08) ? rng.int(6, 12) : rng.int(24, 40),
      srpRate: rng.range(25, 70), vr: rng.range(0.03, 0.09),
    };
  }

  function addToLot(car: Car) {
    if (car.disp !== "wholesale") car.retailDisp = car.disp;
    cars.push(car);
    onLot.get(car.store.storeId)!.push(car);
  }

  function nextStock(store: StoreConfig, kind: "used" | "tradeU" | "acq" | "newStk"): string {
    const s = seq.get(store.storeId)!;
    s[kind] += 1;
    if (kind === "acq") return `${ACQ_PREFIX}${s.acq}`;
    if (kind === "tradeU") return `${s.tradeU}B`;
    return String(s[kind]);
  }

  // Opening inventory: a lot full of the "before" mix, with ages spread out.
  for (const store of STORES) {
    for (let i = 0; i < store.usedStock; i++) {
      const group = pickGroup(carRng, BUY_MIX_BEFORE);
      const ageDays = Math.floor(carRng.range(0, 1) * GROUPS[group].maxAge * 1.2);
      const source = carRng.weighted<UsedSource>(["Auction", "New Car Trade", "Used Car Trade", "Street Purchase"], [5, 3, 1, 1]);
      const car = makeCar({
        store, date: simStart, inDate: addDays(simStart, -ageDays), source, group,
        stk: nextStock(store, "used"), buyFactor: [0.98, 1.04],
      });
      if (car.sellAge <= ageDays) car.sellAge = ageDays + carRng.range(1, 25);
      addToLot(car);
    }
  }

  // ---- Deals ---------------------------------------------------------------------------------
  const dealRng = root.fork("deals");
  const workDaysByMonth = new Map<string, number>();
  for (let d = addDays(simStart, -31); d <= addDays(today, 62); d = addDays(d, 1)) {
    const k = d.slice(0, 7);
    workDaysByMonth.set(k, (workDaysByMonth.get(k) ?? 0) + (isWorkingDay(d) ? 1 : 0));
  }

  function financeFor(store: StoreConfig, isNew: boolean, disp: Disp): FinanceType {
    const rng = dealRng;
    if (!isNew && disp === "subprime" && rng.chance(0.65)) return "subprime";
    const sub = (isNew ? 0.1 : 0.2) + store.subprimeBoost;
    const lease = isNew ? 0.27 : 0.015;
    const cash = isNew ? 0.11 : 0.17;
    return rng.weighted<FinanceType>(["prime", "subprime", "cash", "lease"], [1 - sub - lease - cash, sub, cash, lease]);
  }

  const BACK_MULT: Record<FinanceType, number> = { prime: 1.02, subprime: 1.32, cash: 0.36, lease: 0.86 };

  function pushDeal(base: Omit<DealRow, "id" | "customer_last_name" | "finance_manager_id" | "created_at" | "is_demo" | "status" | "trade_status">, store: StoreConfig, hasTrade: TradeRow | null, splitOk = true): DealRow {
    const rng = dealRng;
    const fiList = fis.get(store.storeId)!;
    const fi = rng.pick(fiList);
    const recent = daysBetween(base.sale_date, today);
    const status = recent <= 3 && rng.chance(recent === 0 ? 0.8 : 0.5) ? "pending" : "closed";
    const deal: DealRow = {
      ...base,
      id: uuid(idRng),
      customer_last_name: rng.pick(LAST_NAMES),
      back_profit: roundTo(base.back_profit * fi.backMult, 5),
      finance_manager_id: fi.id,
      created_at: stamp(rng, base.sale_date),
      is_demo: true,
      status,
      trade_status: hasTrade ? "has_trade" : "no_trade",
    };
    result.deals.push(deal);
    if (hasTrade) result.trades.push({ ...hasTrade, deal_id: deal.id });
    const team = people.get(store.storeId)!;
    const first = rng.weighted(team, team.map((p) => p.weight));
    if (splitOk && rng.chance(0.1)) {
      let second = rng.weighted(team, team.map((p) => p.weight));
      if (second.id === first.id) second = team[(team.indexOf(first) + 1) % team.length];
      result.dealSalespeople.push({ id: uuid(idRng), deal_id: deal.id, salesperson_id: first.id, share_percent: 50 });
      result.dealSalespeople.push({ id: uuid(idRng), deal_id: deal.id, salesperson_id: second.id, share_percent: 50 });
    } else {
      result.dealSalespeople.push({ id: uuid(idRng), deal_id: deal.id, salesperson_id: first.id, share_percent: 100 });
    }
    // A few customers walk first: a dead deal on the same car a few days earlier.
    const walkedOn = addDays(deal.sale_date, -rng.int(1, 4));
    if (rng.chance(0.015) && walkedOn >= start) {
      result.deals.push({
        ...deal, id: uuid(idRng), status: "dead", customer_last_name: rng.pick(LAST_NAMES),
        sale_date: walkedOn, created_at: stamp(rng, walkedOn), trade_status: "no_trade",
      });
    }
    return deal;
  }

  /** A trade-in for a deal; retail trades become Pre-Owned inventory a day or two later. */
  function makeTrade(store: StoreConfig, date: string, fromNew: string | null): TradeRow {
    const rng = dealRng;
    const group = pickGroup(rng, { star: 0.2, solid: 0.4, weak: 0.25, dog: 0.15 });
    const m = pickModel(rng, store, group);
    const year = yearOf(date) - rng.weighted([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], [3, 6, 8, 8, 7, 6, 5, 4, 3, 2, 2]);
    const odometer = roundTo((yearOf(date) - year + 0.5) * rng.range(10000, 17000), 1);
    const market = marketValue(m, year, odometer, date);
    const acv = roundTo(market * rng.range(0.78, 0.86), 100);
    const allowance = acv + roundTo(rng.range(0, fromNew ? 1800 : 900), 100);
    const guided = daysBetween(acqStart, date) >= 30;
    const wholesale =
      yearOf(date) - year > 10 || odometer > 140000 || rng.chance(0.08) ||
      (group === "dog" && rng.chance(guided ? 0.8 : 0.25)) || (group === "weak" && guided && rng.chance(0.35));
    const stk = fromNew ? `${fromNew}A` : nextStock(store, "tradeU");
    const trade: TradeRow = {
      id: uuid(idRng), deal_id: "", stock_number: stk, year, make: m.make, model: m.model,
      vin: makeVin(rng, WMI[m.make] ?? "1FM", year), acv, allowance, exit_strategy: wholesale ? "wholesale" : "retail",
    };
    const car = makeCar({
      store, date, inDate: addDays(date, rng.int(1, 3)), source: fromNew ? "New Car Trade" : "Used Car Trade",
      model: m, year, odometer, stk, buyFactor: [acv / Math.max(1, roundTo(market * 0.855, 25)), acv / Math.max(1, roundTo(market * 0.855, 25))],
    });
    car.vin = trade.vin;
    if (wholesale) {
      car.disp = "wholesale";
      car.wholesaleFrom = car.inDate;
      car.exitDate = addDays(car.inDate, rng.int(3, 9));
      car.exitType = "wholesale";
    }
    addToLot(car);
    return trade;
  }

  function tradeRateOf(car: Car): number {
    return clamp(SOURCE_PROFILES[car.source].tradeRate + GROUPS[car.group].trade + TUNE[car.source].trade, 0.05, 0.7);
  }

  function sellUsed(car: Car, date: string) {
    const rng = dealRng;
    const price = priceOn(car, date);
    const discount = roundTo(price * rng.range(0, 0.028), 50);
    const salePrice = price - discount;
    const fin = financeFor(car.store, false, car.disp);
    const backBase = Math.max(0, rng.normal(SOURCE_PROFILES[car.source].back + GROUPS[car.group].back + TUNE[car.source].back, 380)) * BACK_MULT[fin];
    const trade = rng.chance(tradeRateOf(car)) ? makeTrade(car.store, date, null) : null;
    car.exitDate = date;
    car.exitType = "sold";
    const deal = pushDeal(
      {
        store_id: car.store.storeId, department_id: car.store.usedDeptId, sale_date: date, stock_number: car.stk,
        vin: car.vin, vehicle_year: car.year, vehicle_make: car.make, vehicle_model: car.model, trim: car.trim,
        body_style: car.body, drivetrain: car.drive, color: car.color, odometer: car.odometer,
        acquisition_source: car.source, finance_type: fin, front_profit: Math.round(salePrice - car.cost),
        back_profit: Math.max(0, backBase), age: daysBetween(car.ageFrom ?? car.inDate, date), sale_price: salePrice,
        list_price: price, msrp: null, sale_mmr: car.mmr, sale_jd: car.jd, sale_books_source: "inventory_snapshot",
        sale_books_at: stamp(rng, date),
      },
      car.store,
      trade
    );
    if (car.acq) {
      const exit = fin === "lease" ? "prime" : fin;
      Object.assign(car.acq, {
        exit_strategy: exit, sold_price: salePrice, front_gross: deal.front_profit, back_gross: deal.back_profit,
        total_gross: deal.front_profit + deal.back_profit, sold_date: deal.status === "closed" ? date : null,
      });
      if (trade) {
        Object.assign(car.acq, {
          has_trade: true, trade_stock_number: trade.stock_number, trade_vin: trade.vin, trade_year: trade.year,
          trade_make: trade.make, trade_model: trade.model, trade_acv: trade.acv, trade_allowance: trade.allowance,
        });
      }
      (car.acq as AcqPurchaseRow & { _dealStatus?: string })._dealStatus = deal.status;
    }
  }

  function sellNew(store: StoreConfig, date: string) {
    const rng = dealRng;
    const lineup = NEW_LINEUPS[store.brand];
    const m = rng.weighted(lineup, lineup.map((x) => x.weight));
    const msrp = roundTo(m.msrp * rng.range(0.94, 1.12), 5);
    const year = monthOf(date) >= 9 && rng.chance(0.7) ? yearOf(date) + 1 : yearOf(date);
    const fin = financeFor(store, true, "retail");
    const front = roundTo(clamp(rng.normal(280, 650), -2500, 2500), 5);
    const back = Math.max(0, rng.normal(1750, 520) * BACK_MULT[fin]);
    const stk = nextStock(store, "newStk");
    const trade = rng.chance(0.42) ? makeTrade(store, date, stk) : null;
    const age = Math.max(1, Math.round(rng.range(0.15, 1.85) * store.newAge * (rng.chance(0.1) ? 2.5 : 1)));
    pushDeal(
      {
        store_id: store.storeId, department_id: store.newDeptId, sale_date: date, stock_number: stk,
        vin: makeVin(rng, WMI[store.brand], year), vehicle_year: year, vehicle_make: store.brand, vehicle_model: m.model,
        trim: rng.pick(m.trims), body_style: m.body, drivetrain: rng.pick(m.drive),
        color: rng.weighted(COLORS, COLOR_WEIGHTS), odometer: rng.int(3, 40), acquisition_source: "Factory",
        finance_type: fin, front_profit: front, back_profit: back, age,
        sale_price: roundTo(msrp - rng.range(0, 0.05) * msrp, 5), list_price: null, msrp, sale_mmr: null,
        sale_jd: null, sale_books_source: null, sale_books_at: null,
      },
      store,
      trade
    );
  }

  // ---- DealerACQ purchases -----------------------------------------------------------------
  const acqRng = root.fork("acquire");
  const acqCars: Car[] = [];

  function buyAcquire(store: StoreConfig, date: string) {
    const rng = acqRng;
    const group = pickGroup(rng, { star: 0.46, solid: 0.44, weak: 0.1, dog: 0 });
    const deliveryDate = addDays(date, rng.int(2, 4));
    const inDate = addDays(deliveryDate, 2);
    const stk = nextStock(store, "acq");
    const car = makeCar({ store, date, inDate, ageFrom: date, source: "DealerACQ Purchase", group, stk, buyFactor: [0.97, 1.0] });
    const reconDays = rng.int(2, 5);
    car.photoDelay = reconDays;
    const fees = rng.int(250, 450);
    const transport = rng.int(150, 375);
    const recon = rng.int(700, 1500);
    const purchasePrice = car.cost - fees - transport - recon;
    const sourceType = rng.weighted<AcqPurchaseRow["source_type"]>(["auction", "dealer", "wholesaler", "private"], [7, 1.5, 1, 0.5]);
    car.acq = {
      id: uuid(idRng), store_id: store.storeId, retail_store_id: store.storeId, dealer_group_id: DEMO_GROUP_ID,
      buyer_id: rng.pick(buyers).id, stage: "sent_to_office", is_incoming: false, stock_number: stk, vin: car.vin,
      vehicle_year: car.year, vehicle_make: car.make, vehicle_model: car.model, vehicle_trim: car.trim,
      body_style: car.body, drivetrain: car.drive, color: car.color, odometer: car.odometer, source_type: sourceType,
      auction_house: sourceType === "auction" ? rng.pick(AUCTION_HOUSES) : null,
      seller_name: sourceType === "auction" ? rng.pick(AUCTION_CONSIGNORS) : sourceType === "dealer" ? "Gateway Pre-Owned" : sourceType === "wholesaler" ? "Midwest Wholesale Group" : "Private seller",
      // Every card arrives complete, so the board shows real work rather than blank fields.
      cr_grade: sourceType === "private" ? "NA" : rng.pick(["3.8", "4.0", "4.2", "4.4", "4.6", "4.8"]),
      transport_scheduled: true,
      purchase_date: date, purchase_price: purchasePrice, auction_fees: fees, transport_cost: transport,
      recon_estimate: roundTo(recon * rng.range(0.85, 1.15), 50), recon_cost: recon, pack_amount: 0,
      purchase_mmr: car.mmr, purchase_jd: car.jd, delivery_date: deliveryDate,
      frontline_date: addDays(inDate, reconDays), recon_description_done: true, recon_merchandising_done: true,
      recon_frontline_done: true, website_price: car.prices[0].price, exit_strategy: null, sold_date: null,
      sold_price: null, front_gross: null, back_gross: null, total_gross: null, wholesale_price: null,
      arb_reason: null, arb_outcome: null, arb_resolved_at: null, notes: null, created_at: stamp(rng, date),
      has_trade: false, trade_stock_number: null, trade_vin: null, trade_year: null, trade_make: null,
      trade_model: null, trade_acv: null, trade_allowance: null,
    };
    if (acqCars.length % 40 === 7) {
      car.forceWholesaleAge = rng.int(45, 60);
      car.sellAge = 9999;
    }
    addToLot(car);
    acqCars.push(car);
  }

  // ---- The day loop ------------------------------------------------------------------------
  const loopRng = root.fork("loop");
  const acqMonth = new Map<string, { key: string; goal: number; bought: number }>();
  /** Monday-to-Friday working days in the month, counting from `from` (inclusive). */
  const monthWeekdays = (key: string, from = `${key}-01`): number => {
    let n = 0;
    for (let d = from < `${key}-01` ? `${key}-01` : from; d.startsWith(key); d = addDays(d, 1)) {
      if (isWorkingDay(d) && dayOfWeek(d) !== 6) n++;
    }
    return Math.max(1, n);
  };
  for (let date = simStart; date <= today; date = addDays(date, 1)) {
    const working = isWorkingDay(date);
    const dow = dayOfWeek(date);
    const monthKey = date.slice(0, 7);
    const season = MONTH_SEASONALITY[monthOf(date)];
    const record = date >= start;

    // DealerACQ buys a set number for each store each month, spread over the weekdays.
    if (date >= acqStart && working && dow !== 6) {
      for (const store of STORES) {
        let m = acqMonth.get(store.storeId);
        if (!m || m.key !== monthKey) {
          const weekdays = monthWeekdays(monthKey);
          const fromStart = monthWeekdays(monthKey, acqStart);
          m = { key: monthKey, goal: Math.round(loopRng.int(ACQ_PER_MONTH[0], ACQ_PER_MONTH[1]) * (fromStart / weekdays)), bought: 0 };
          acqMonth.set(store.storeId, m);
        }
        const left = monthWeekdays(monthKey, date);
        const due = (m.goal - m.bought) / left;
        let n = Math.floor(due) + (loopRng.chance(due - Math.floor(due)) ? 1 : 0);
        // Keep every incoming stage on the board: a buy for each store on each of the last weekdays.
        if (daysBetween(date, today) <= 6) n = Math.max(n, 1);
        m.bought += n;
        for (let i = 0; i < n; i++) buyAcquire(store, date);
      }
    }
    // Once DealerACQ's cars are flowing the lots carry more, so more go out the door.
    const lift = 1 + ACQ_STOCK_LIFT * clamp(daysBetween(acqStart, date) / 60, 0, 1);

    for (const store of STORES) {
      const lot = onLot.get(store.storeId)!;
      // Keep the lot near its stocking target: auction runs on weekdays, lease returns, street buys.
      if (working && dow !== 6) {
        const pipeline = lot.filter((c) => c.inDate > date).length;
        const present = lot.filter((c) => !c.exitDate && c.disp !== "wholesale").length - pipeline;
        const need = Math.round(store.usedStock * lift) - present - pipeline;
        const buys = need > 0 ? Math.ceil(need * 0.3) : 0;
        for (let i = 0; i < buys; i++) {
          const source = loopRng.weighted<UsedSource>(["Auction", "Street Purchase", "Lease Return", "Internal Transfer"], [7.4, 1.1, 0.9, 0.65]);
          const group = pickGroup(loopRng, buyMix(date));
          // Lease returns are the store's own brand; transfers come from the sister stores.
          const sisters = USED_MODELS.filter((m) => m.make !== store.brand && STORES.some((s) => s.brand === m.make) && m.group === group);
          const model =
            source === "Lease Return" ? loopRng.pick(USED_MODELS.filter((m) => m.make === store.brand))
            : source === "Internal Transfer" && sisters.length ? loopRng.pick(sisters)
            : undefined;
          addToLot(
            makeCar({
              store, date, inDate: addDays(date, loopRng.int(2, 5)), source, group: model ? model.group : group, model,
              stk: nextStock(store, "used"),
              buyFactor: source === "Street Purchase" ? [0.92, 0.98] : source === "Lease Return" ? [0.96, 0.99] : source === "Internal Transfer" ? [0.98, 1.02] : [0.99, 1.045],
            })
          );
        }
      }

      for (const car of lot) {
        if (car.exitDate || car.inDate >= date) continue;
        const age = daysBetween(car.inDate, date);
        // Markdowns on a schedule; disciplined stores stick to it.
        if ([10, 17, 24, 31, 45, 60, 75].includes(age) && loopRng.chance(store.pricingDiscipline)) {
          const cut = retailPrice(priceOn(car, date) - car.market * loopRng.range(MARKDOWN_SHARE * 0.7, MARKDOWN_SHARE * 1.3));
          if (cut < priceOn(car, date)) car.prices.push({ date, price: cut });
        } else if (age === 3 && loopRng.chance(0.03)) {
          car.prices.push({ date, price: priceOn(car, date) + 500 });
        }
        // Aged units go to wholesale.
        // Stores slow to mark down also hang on to old cars longer before sending them to auction.
        const wholesaleAge = car.forceWholesaleAge ?? 92 + Math.round((1 - store.pricingDiscipline) * 50) + (car.stk.charCodeAt(car.stk.length - 1) % 25);
        if (car.disp !== "wholesale" && age >= wholesaleAge) {
          car.disp = "wholesale";
          car.wholesaleFrom = date;
          car.exitDate = addDays(date, loopRng.int(4, 10));
          car.exitType = "wholesale";
          continue;
        }
        if (!working || car.disp === "wholesale") continue;
        // Each point of markdown below the opening price brings the buyer about 2.5% sooner.
        const pom = (priceOn(car, date) / car.market) * 100;
        const pull = clamp(1 - 0.025 * (car.initialPom - pom), 0.7, 1);
        const due = Math.max(car.photoDelay + 1, car.sellAge * pull);
        const p = age >= due ? 0.42 * season * (WEEKDAY_WEIGHT[dow] / MEAN_WEEKDAY) : 0;
        if (loopRng.chance(clamp(p, 0, 0.9))) {
          if (record) sellUsed(car, date);
          else {
            car.exitDate = date;
            car.exitType = "sold";
            if (loopRng.chance(tradeRateOf(car))) makeTrade(store, date, null);
          }
        }
      }

      // New-car sales.
      if (working) {
        const perDay = (store.newPerMonth * season) / (workDaysByMonth.get(monthKey) ?? 25);
        const n = loopRng.poisson(perDay * (WEEKDAY_WEIGHT[dow] / MEAN_WEEKDAY));
        for (let i = 0; i < n; i++) {
          if (record) sellNew(store, date);
          else if (loopRng.chance(0.42)) makeTrade(store, date, String(nextStock(store, "newStk")));
        }
      }

      // Drop gone cars from the working lot list (they stay in `cars` for snapshots).
      for (let i = lot.length - 1; i >= 0; i--) {
        const c = lot[i];
        if (c.exitDate && c.exitDate < date) lot.splice(i, 1);
      }
    }
  }

  finishAcquire(result, acqCars, acqRng, idRng, today);
  buildGoals(result, workDaysByMonth, root.fork("goals"));
  result.snapshots = buildSnapshots(cars, snapStart, today);
  for (const c of cars) {
    if (/^\d+$/.test(c.stk) && (!c.exitDate || c.exitDate >= snapStart) && c.inDate < today) {
      result.invTags.push({ store_id: c.store.storeId, stk: c.stk, source: c.source });
    }
  }
  return result;
}

// ---- Acquire stages ------------------------------------------------------------------------

const STAGE_FLOW: AcqStage[] = ["sent_to_office", "in_transit", "awaiting_bos", "need_to_stock_in", "recon", "frontline"];

function finishAcquire(result: SimResult, acqCars: Car[], rng: Rng, idRng: Rng, today: string) {
  // One car on the line long enough to give up on: waiting in the wholesale queue today.
  const queued = acqCars.find((c) => !c.exitDate && daysBetween(c.acq!.purchase_date, today) >= 30);
  if (queued) {
    queued.wholesaleFrom = addDays(today, -1);
    queued.exitDate = addDays(today, 3);
    queued.exitType = "wholesale";
  }
  // Honest misses besides the auction losses: one open arbitration, one settled.
  const late = acqCars.filter((c) => {
    const d = daysBetween(c.acq!.purchase_date, today);
    return d >= 5 && d <= 12 && !c.exitDate;
  });
  const midSold = acqCars.filter((c) => {
    const d = daysBetween(c.acq!.purchase_date, today);
    return d > 60 && d < 110 && c.exitType === "sold";
  });

  for (const car of acqCars) {
    const a = car.acq!;
    const events: { stage: AcqStage; date: string; note?: string }[] = [];
    const transitDays = Math.max(1, daysBetween(a.purchase_date, a.delivery_date!) - 1);
    const timeline: [AcqStage, string][] = [
      ["sent_to_office", a.purchase_date],
      ["in_transit", addDays(a.purchase_date, Math.min(1, transitDays))],
      ["awaiting_bos", a.delivery_date!],
      ["need_to_stock_in", addDays(a.delivery_date!, 1)],
      ["recon", car.inDate],
      ["frontline", a.frontline_date!],
    ];
    for (const [stage, date] of timeline) if (date <= today) events.push({ stage, date });
    const dealStatus = (a as AcqPurchaseRow & { _dealStatus?: string })._dealStatus;
    delete (a as AcqPurchaseRow & { _dealStatus?: string })._dealStatus;
    if (car.exitType === "sold" && car.exitDate) {
      events.push({ stage: "pending_sale", date: car.exitDate });
      if (dealStatus === "closed") events.push({ stage: "sold", date: addDays(car.exitDate, 0) });
    } else if (car.exitType === "wholesale" && car.wholesaleFrom && car.wholesaleFrom <= today) {
      a.exit_strategy = "wholesale";
      events.push({ stage: "wholesale", date: car.wholesaleFrom, note: "Not getting looks; sending it to auction" });
      if (car.exitDate && car.exitDate <= today) {
        a.wholesale_price = roundTo(car.mmr * rng.range(0.9, 0.97), 25);
        a.front_gross = Math.round(a.wholesale_price - car.cost);
        a.back_gross = null;
        a.total_gross = a.front_gross;
        a.sold_date = car.exitDate;
        a.notes = "Missed on this one: it never found a retail buyer.";
        events.push({ stage: "sold", date: car.exitDate, note: "Sold at auction" });
      }
    }
    a.stage = events[events.length - 1]?.stage ?? "sent_to_office";
    if (a.stage === "frontline" && !car.exitDate) a.frontline_date = a.frontline_date!;
    // Stages not reached yet: clear the dates that haven't happened.
    if (a.frontline_date! > today) a.frontline_date = null;
    if (a.delivery_date! > today) a.delivery_date = null;
    if (!["recon", "frontline", "pending_sale", "sold", "wholesale"].includes(a.stage)) {
      a.recon_cost = null;
      a.recon_description_done = false;
      a.recon_merchandising_done = false;
      a.recon_frontline_done = false;
    } else if (a.stage === "recon") {
      a.recon_merchandising_done = false;
      a.recon_frontline_done = false;
    }
    a.is_incoming = STAGE_FLOW.indexOf(a.stage) >= 0 && STAGE_FLOW.indexOf(a.stage) <= 3;
    pushEvents(result, a, events, rng, idRng);
    result.acqPurchases.push(a);
  }

  const arbOpen = late[0];
  if (arbOpen) {
    const a = arbOpen.acq!;
    a.stage = "arbitration";
    a.arb_reason = "Frame damage not disclosed on the condition report";
    a.notes = "Filed with the auction; waiting on their inspection.";
    arbOpen.exitDate = addDays(today, -1);
    arbOpen.exitType = "arbitration";
    replaceLastEvent(result, a, "arbitration");
  }
  const arbDone = midSold[0];
  if (arbDone) {
    const a = arbDone.acq!;
    a.stage = "arbitration_complete";
    a.arb_reason = "Transmission slipping; not on the condition report";
    a.arb_outcome = "Seller credited $1,450 toward the repair";
    a.arb_resolved_at = new Date(`${addDays(a.purchase_date, 12)}T16:00:00-06:00`).toISOString();
    a.notes = "Arbitration won; car retailed after the repair.";
    a.back_gross = a.back_gross ?? 0;
    a.front_gross = (a.front_gross ?? 0) + 1450 - 1600;
    a.total_gross = (a.front_gross ?? 0) + (a.back_gross ?? 0);
    replaceLastEvent(result, a, "arbitration_complete");
  }
}

function pushEvents(result: SimResult, a: AcqPurchaseRow, events: { stage: AcqStage; date: string; note?: string }[], rng: Rng, idRng: Rng) {
  let prev: AcqStage | null = null;
  for (const e of events) {
    if (e.stage === prev) continue;
    const row: AcqStageEventRow = {
      id: uuid(idRng), purchase_id: a.id, from_stage: prev, to_stage: e.stage, note: e.note ?? null,
      created_at: stamp(rng, e.date, 8, 18),
    };
    result.acqStageEvents.push(row);
    prev = e.stage;
  }
}

function replaceLastEvent(result: SimResult, a: AcqPurchaseRow, stage: AcqStage) {
  const mine = result.acqStageEvents.filter((e) => e.purchase_id === a.id);
  const last = mine[mine.length - 1];
  if (!last) return;
  if (last.to_stage === "sold" || last.to_stage === "pending_sale") {
    last.to_stage = stage;
  } else {
    result.acqStageEvents.push({ ...last, id: `${last.id.slice(0, 24)}${"a".repeat(12)}`, from_stage: last.to_stage, to_stage: stage });
  }
}

// ---- Goals -----------------------------------------------------------------------------------

function buildGoals(result: SimResult, workDays: Map<string, number>, rng: Rng) {
  const counts = new Map<string, number>();
  for (const d of result.deals) {
    if (d.status === "dead") continue;
    const k = `${d.department_id}|${d.sale_date.slice(0, 7)}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const currentMonth = result.today.slice(0, 7);
  const months = new Set(result.deals.map((d) => d.sale_date.slice(0, 7)));
  for (const store of STORES) {
    for (const dept of [store.newDeptId, store.usedDeptId]) {
      for (const month of months) {
        let units = counts.get(`${dept}|${month}`) ?? 0;
        if (month === currentMonth) {
          let elapsed = 0;
          for (let d = `${month}-01`; d <= result.today; d = addDays(d, 1)) if (isWorkingDay(d)) elapsed++;
          units = Math.round((units / Math.max(1, elapsed)) * (workDays.get(month) ?? 25));
        } else if (month === result.start.slice(0, 7)) {
          continue;
        }
        result.goals.push({
          department_id: dept, year: Number(month.slice(0, 4)), month: Number(month.slice(5, 7)),
          volume_goal: Math.max(10, roundTo(units * rng.range(0.92, 1.1), 5)),
        });
      }
    }
  }
}

// ---- vAuto-style daily files ---------------------------------------------------------------

export const SNAPSHOT_HEADERS = [
  "stk", "vin", "veh", "body", "age", "ph", "cost", "price", "pom", "last_price_change", "at_srp",
  "at_vdp", "cars_srp", "cars_vdp", "mmr", "jd", "disp", "odometer",
];

function buildSnapshots(cars: Car[], snapStart: string, today: string): SnapshotFile[] {
  const files: SnapshotFile[] = [];
  for (const store of STORES) {
    const mine = cars.filter((c) => c.store.storeId === store.storeId);
    for (let date = snapStart; date <= today; date = addDays(date, 1)) {
      const lines = [SNAPSHOT_HEADERS.join(",")];
      for (const c of mine) {
        if (c.inDate >= date) continue;
        if (c.exitDate && c.exitDate < date) continue;
        const age = daysBetween(c.ageFrom ?? c.inDate, date);
        const price = priceOn(c, date);
        const disp: Disp = c.wholesaleFrom && date >= c.wholesaleFrom ? "wholesale" : c.retailDisp;
        const pom = Math.round((price / c.market) * 1000) / 10;
        const lotAge = daysBetween(c.inDate, date);
        const srp = Math.round(c.srpRate * lotAge * (disp === "wholesale" ? 0.2 : 1));
        const vdp = Math.round(srp * c.vr);
        const ph = lotAge >= c.photoDelay ? c.photoCount : lotAge >= c.photoDelay - 1 ? Math.min(c.photoCount, 8) : 0;
        lines.push(
          [
            c.stk, c.vin, `${c.year} ${c.make} ${c.model} ${c.trim}`, c.body, age, ph, c.cost,
            disp === "wholesale" ? "" : price, disp === "wholesale" ? "" : pom, lastChangeOn(c, date),
            Math.round(srp * 0.6), Math.round(vdp * 0.6), srp - Math.round(srp * 0.6), vdp - Math.round(vdp * 0.6),
            c.mmr, c.jd, disp === "retail" ? "Retail" : disp === "subprime" ? "Subprime" : "Wholesale", c.odometer,
          ].join(",")
        );
      }
      files.push({ store_id: store.storeId, date, filename: `demo-${store.brand.toLowerCase()}-${date}.csv`, csv: lines.join("\n") });
    }
  }
  return files;
}
