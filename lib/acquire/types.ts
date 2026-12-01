/** Acquire purchase pipeline — types and stage/source constants. */

/** Core pipeline statuses (before sold / exit). */
export const ACQ_PIPELINE_STAGES = [
  "awaiting_bos",
  "need_to_stock_in",
  "sent_to_office",
  "in_transit",
  "recon",
  "frontline",
  "pending_sale",
  "wholesale",
  "arbitration",
] as const;

export const ACQ_COMPLETED_STAGES = [
  "sold",
  "arbitration_complete",
  "seller_unwind",
] as const;

/** Active queue includes Demo (not a completed exit). */
export const ACQ_ACTIVE_STAGES = [...ACQ_PIPELINE_STAGES, "demo"] as const;

/** Display / dropdown order: pipeline → sold exits → Demo last. */
export const ACQ_STAGES = [
  ...ACQ_PIPELINE_STAGES,
  ...ACQ_COMPLETED_STAGES,
  "demo",
] as const;

export type AcqPurchaseStage = (typeof ACQ_STAGES)[number];

export const ACQ_EXIT_STAGES = ACQ_COMPLETED_STAGES;

/**
 * Stages not expected on the daily inventory export — missing-from-inventory
 * flags skip these (plus On Hold cars).
 */
export const ACQ_INVENTORY_EXPORT_EXEMPT_STAGES = [
  "sold",
  "arbitration_complete",
  "seller_unwind",
  "wholesale",
] as const;

export const ACQ_EXIT_STRATEGIES = [
  "prime",
  "subprime",
  "cash",
  "wholesale",
  "internal_transfer",
  "arbitrated",
] as const;
export type AcqExitStrategy = (typeof ACQ_EXIT_STRATEGIES)[number];

export const ACQ_SOURCE_TYPES = [
  "auction",
  "rental",
  "private",
  "dealer",
  "wholesaler",
] as const;

export type AcqSourceType = (typeof ACQ_SOURCE_TYPES)[number];

export const ACQ_STAGE_LABELS: Record<AcqPurchaseStage, string> = {
  awaiting_bos: "Awaiting BOS",
  need_to_stock_in: "Need to Stock In",
  sent_to_office: "Sent to Office",
  in_transit: "In Transit",
  recon: "Recon",
  frontline: "Frontline",
  pending_sale: "Pending Sale",
  wholesale: "Wholesale",
  arbitration: "Arbitration",
  sold: "Sold",
  arbitration_complete: "Arbitration Complete",
  seller_unwind: "Seller Unwind",
  demo: "Demo",
};

export const ACQ_EXIT_STRATEGY_LABELS: Record<AcqExitStrategy, string> = {
  prime: "Prime",
  subprime: "Subprime",
  cash: "Cash",
  wholesale: "Wholesale",
  internal_transfer: "Internal Transfer",
  arbitrated: "Arbitrated",
};

export const ACQ_SOURCE_LABELS: Record<AcqSourceType, string> = {
  auction: "Auction",
  rental: "Rental",
  private: "Private Party",
  dealer: "Outside Dealer",
  wholesaler: "Wholesaler",
};

/** Sellers that do not provide auction condition reports — CR should be "NA". */
export const ACQ_SELLERS_WITHOUT_CR_GRADE = [
  "enterprise",
  "gateway car connection",
] as const;

export function sellerSkipsCrGrade(seller: string | null | undefined): boolean {
  const s = (seller ?? "").trim().toLowerCase();
  return (ACQ_SELLERS_WITHOUT_CR_GRADE as readonly string[]).includes(s);
}

/** Blank CR becomes "NA" for sellers that never supply a condition grade. */
export function resolveCrGrade(
  seller: string | null | undefined,
  crGrade: string | null | undefined
): string | null {
  const grade = (crGrade ?? "").trim();
  if (grade) return grade;
  if (sellerSkipsCrGrade(seller)) return "NA";
  return null;
}

export const ACQ_SOURCE_COLORS: Record<
  AcqSourceType,
  { stripe: string; glow: string; badge: string }
> = {
  auction: { stripe: "#7AA7FF", glow: "#1a2740", badge: "#3d5a8a" },
  rental: { stripe: "#58B8E8", glow: "#152832", badge: "#2a5a6e" },
  private: { stripe: "#2FBF71", glow: "#15281f", badge: "#1f5a3a" },
  dealer: { stripe: "#F08C2E", glow: "#2a1f14", badge: "#6e4a1f" },
  wholesaler: { stripe: "#C084FC", glow: "#24182e", badge: "#5b3a7a" },
};

/** Card chrome colors keyed by pipeline status (front of purchase cards). */
export type AcqCardTheme = { stripe: string; glow: string; badge: string };

export const ACQ_STAGE_COLORS: Record<AcqPurchaseStage, AcqCardTheme> = {
  awaiting_bos: { stripe: "#D4A574", glow: "#2a2018", badge: "#6b4e2e" },
  need_to_stock_in: { stripe: "#E8C547", glow: "#2a2410", badge: "#6b5a1a" },
  sent_to_office: { stripe: "#C4A484", glow: "#241c14", badge: "#5a4630" },
  in_transit: { stripe: "#7EC8E8", glow: "#152832", badge: "#2a5a6e" },
  recon: { stripe: "#4A90D9", glow: "#152036", badge: "#1e4a7a" },
  frontline: { stripe: "#7DCF9A", glow: "#15281f", badge: "#1f5a3a" },
  pending_sale: { stripe: "#F472B6", glow: "#2a1524", badge: "#7a3a5a" },
  wholesale: { stripe: "#F08C2E", glow: "#2a1f14", badge: "#6e4a1f" },
  arbitration: { stripe: "#EF4444", glow: "#2a1414", badge: "#7a2a2a" },
  sold: { stripe: "#1FA96A", glow: "#0c1f16", badge: "#0d5c38" },
  arbitration_complete: { stripe: "#71717a", glow: "#0c0c0e", badge: "#27272a" },
  seller_unwind: { stripe: "#A78BFA", glow: "#1a1428", badge: "#4c3a7a" },
  demo: { stripe: "#A1A1AA", glow: "#0c0c0e", badge: "#27272a" },
};

/** On Hold overrides stage theme so held cars read as yellow at a glance. */
export const ACQ_ON_HOLD_COLORS: AcqCardTheme = {
  stripe: "#F5D76E",
  glow: "#2a2410",
  badge: "#7a6a1f",
};

export function purchaseCardColors(
  p: Pick<AcqPurchase, "stage" | "on_hold">
): AcqCardTheme {
  if (p.on_hold) return ACQ_ON_HOLD_COLORS;
  return ACQ_STAGE_COLORS[p.stage] ?? ACQ_STAGE_COLORS.need_to_stock_in;
}

export type AcqBuyer = {
  id: string;
  dealer_group_id: string;
  name: string;
  active: boolean;
};

export type AcqPurchase = {
  id: string;
  store_id: string | null;
  dealer_group_id: string;
  stage: AcqPurchaseStage;
  /** Title/office hold — not a pipeline stage. */
  on_hold: boolean;
  /** Transport booked with broker/carrier — not a pipeline stage. */
  transport_scheduled: boolean;
  is_incoming: boolean;
  buyer_id: string | null;
  stock_number: string | null;
  vin: string | null;
  vehicle_year: number | null;
  vehicle_make: string | null;
  vehicle_model: string | null;
  vehicle_trim: string | null;
  color: string | null;
  body_style: string | null;
  drivetrain: string | null;
  odometer: number | null;
  source_type: AcqSourceType;
  auction_house: string | null;
  seller_name: string | null;
  cr_grade: string | null;
  purchase_date: string | null;
  purchase_price: number | null;
  auction_fees: number | null;
  transport_cost: number | null;
  recon_estimate: number | null;
  /** Actual recon cost */
  recon_cost: number | null;
  purchase_mmr: number | null;
  purchase_jd: number | null;
  live_matched: boolean;
  live_cost: number | null;
  live_mmr: number | null;
  live_jd: number | null;
  live_price: number | null;
  /** Adjusted % of market from Inventory Command overlay */
  live_pom: number | null;
  live_photo_count: number | null;
  /** Live SRP / VDP / age from Inventory Command overlay (when synced). */
  live_srp?: number | null;
  live_vdp?: number | null;
  live_age?: number | null;
  /** Days since last website price change (from inv_units.dsr). */
  live_dsr?: number | null;
  live_synced_at: string | null;
  frozen_mmr: number | null;
  frozen_jd: number | null;
  frozen_at: string | null;
  delivery_date: string | null;
  recon_description_done: boolean;
  recon_merchandising_done: boolean;
  recon_frontline_done: boolean;
  frontline_date: string | null;
  website_price: number | null;
  sold_date: string | null;
  sold_price: number | null;
  front_gross: number | null;
  back_gross: number | null;
  total_gross: number | null;
  /** Reported payable inputs. Visible only to platform and owner admins. */
  reported_front_gross: number | null;
  reported_back_gross: number | null;
  pack_amount: number | null;
  buy_fee: number | null;
  /** Destination store for an internal transfer. */
  retail_store_id: string | null;
  /** Date the retail store sold an internal transfer. */
  retail_sold_date: string | null;
  next_store_profit: number | null;
  exit_strategy: AcqExitStrategy | string | null;
  has_trade: boolean;
  trade_stock_number: string | null;
  trade_vin: string | null;
  trade_year: number | null;
  trade_make: string | null;
  trade_model: string | null;
  trade_acv: number | null;
  trade_allowance: number | null;
  notes: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  /**
   * Days since entering the current pipeline stage (from latest matching
   * acq_stage_events). Enriched on the purchases page — not a DB column.
   */
  days_in_step?: number | null;
  /**
   * Cost to market (%) from the latest inventory upload. Enriched on the
   * purchases page for the Source scorecard — not a DB column.
   */
  live_ctm?: number | null;
  /**
   * ISO timestamp when the purchase entered its current stage. Enriched on
   * the purchases page for Time in Step (DDHHMM) — not a DB column.
   */
  stage_entered_at?: string | null;
};

export function isCompletedStage(stage: AcqPurchaseStage): boolean {
  return (ACQ_COMPLETED_STAGES as readonly string[]).includes(stage);
}

export function isExitStage(stage: AcqPurchaseStage): boolean {
  return isCompletedStage(stage);
}

export function isActiveStage(stage: AcqPurchaseStage): boolean {
  return (ACQ_ACTIVE_STAGES as readonly string[]).includes(stage);
}

export function normalizeSourceType(v: string | null | undefined): AcqSourceType {
  if (v === "other") return "wholesaler";
  if ((ACQ_SOURCE_TYPES as readonly string[]).includes(v ?? "")) {
    return v as AcqSourceType;
  }
  return "auction";
}
