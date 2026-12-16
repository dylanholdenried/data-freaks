/** Rows the simulator produces, shaped like the demo database tables they load into. */

export type FinanceType = "prime" | "subprime" | "cash" | "lease";
export type DealStatus = "pending" | "closed" | "dead";
export type Disp = "retail" | "subprime" | "wholesale";

export type DealRow = {
  id: string;
  store_id: string;
  department_id: string;
  customer_last_name: string;
  sale_date: string;
  stock_number: string;
  vin: string;
  vehicle_year: number;
  vehicle_make: string;
  vehicle_model: string;
  trim: string;
  body_style: string;
  drivetrain: string;
  color: string;
  odometer: number;
  acquisition_source: string;
  finance_type: FinanceType;
  front_profit: number;
  back_profit: number;
  age: number;
  sale_price: number;
  list_price: number | null;
  msrp: number | null;
  sale_mmr: number | null;
  sale_jd: number | null;
  sale_books_source: "inventory_snapshot" | null;
  sale_books_at: string | null;
  status: DealStatus;
  trade_status: "no_trade" | "has_trade";
  finance_manager_id: string;
  created_at: string;
  is_demo: true;
};

export type TradeRow = {
  id: string;
  deal_id: string;
  stock_number: string | null;
  year: number;
  make: string;
  model: string;
  vin: string;
  acv: number;
  allowance: number;
  exit_strategy: "retail" | "wholesale";
};

export type DealSalespersonRow = { id: string; deal_id: string; salesperson_id: string; share_percent: number };

export type AcqStage =
  | "sent_to_office" | "in_transit" | "awaiting_bos" | "need_to_stock_in" | "recon" | "frontline"
  | "pending_sale" | "sold" | "wholesale" | "arbitration" | "arbitration_complete";

export type AcqPurchaseRow = {
  id: string;
  store_id: string;
  retail_store_id: string;
  dealer_group_id: string;
  buyer_id: string;
  stage: AcqStage;
  is_incoming: boolean;
  stock_number: string;
  vin: string;
  vehicle_year: number;
  vehicle_make: string;
  vehicle_model: string;
  vehicle_trim: string;
  body_style: string;
  drivetrain: string;
  color: string;
  odometer: number;
  source_type: "auction" | "dealer" | "private" | "wholesaler";
  auction_house: string | null;
  seller_name: string | null;
  cr_grade: string | null;
  transport_scheduled: boolean;
  purchase_date: string;
  purchase_price: number;
  auction_fees: number;
  transport_cost: number;
  recon_estimate: number;
  recon_cost: number | null;
  pack_amount: number;
  purchase_mmr: number;
  purchase_jd: number;
  delivery_date: string | null;
  frontline_date: string | null;
  recon_description_done: boolean;
  recon_merchandising_done: boolean;
  recon_frontline_done: boolean;
  website_price: number | null;
  exit_strategy: string | null;
  sold_date: string | null;
  sold_price: number | null;
  front_gross: number | null;
  back_gross: number | null;
  total_gross: number | null;
  wholesale_price: number | null;
  arb_reason: string | null;
  arb_outcome: string | null;
  arb_resolved_at: string | null;
  notes: string | null;
  /** The trade on the retail deal, as the purchase card records it (Trade % on Acquire Performance). */
  has_trade: boolean;
  trade_stock_number: string | null;
  trade_vin: string | null;
  trade_year: number | null;
  trade_make: string | null;
  trade_model: string | null;
  trade_acv: number | null;
  trade_allowance: number | null;
  created_at: string;
};

export type AcqStageEventRow = {
  id: string;
  purchase_id: string;
  from_stage: AcqStage | null;
  to_stage: AcqStage;
  note: string | null;
  created_at: string;
};

export type NamedRow = { id: string; store_id: string; name: string; active: true; is_demo: true };

export type SnapshotFile = { store_id: string; date: string; filename: string; csv: string };

export type SimResult = {
  today: string;
  start: string;
  acqStart: string;
  salespeople: NamedRow[];
  financeManagers: NamedRow[];
  sources: NamedRow[];
  sourceDepartments: { acquisition_source_id: string; department_id: string }[];
  departmentMakes: { department_id: string; make: string }[];
  goals: { department_id: string; year: number; month: number; volume_goal: number }[];
  calendar: { store_id: string; date: string; is_working_day: boolean; is_demo: true }[];
  deals: DealRow[];
  trades: TradeRow[];
  dealSalespeople: DealSalespersonRow[];
  snapshots: SnapshotFile[];
  /** Manual source tags for plain-number stock (auction, street, lease return), as managers set them. */
  invTags: { store_id: string; stk: string; source: string }[];
  acqBuyers: { id: string; dealer_group_id: string; name: string; active: true }[];
  acqPurchases: AcqPurchaseRow[];
  acqStageEvents: AcqStageEventRow[];
};
