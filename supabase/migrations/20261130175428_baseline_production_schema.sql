-- =============================================================================
-- BASELINE: the complete DealerACQ database schema, exported from production
-- (Supabase project wcovtrhaynfvufwdcyjm) on 2026-11-30.
--
-- It covers every change up to and including production migration
-- 20261130175428 (security_phase2_batch1), which is why it carries that version.
-- Production already has all of this, so this file is NEVER applied to production.
-- It exists so a brand-new database (staging, local, tests) can be built from the repo.
--
-- Proof it matches production: `npm run db:verify` loads this file into a scratch
-- Postgres 17 and prints a fingerprint; supabase/tests/schema-fingerprint.sql run
-- against production must print the same fingerprint.
--
-- Scope: the "public" schema only (tables, types, functions, triggers, row-level
-- security, policies, grants). Supabase manages auth, storage and realtime itself.
-- No data is included. The 83 older migration files are kept, for history only,
-- in supabase/migrations_archive/.
--
-- From here on, every database change is a new file in supabase/migrations/.
-- =============================================================================

SET check_function_bodies = false;
SELECT pg_catalog.set_config('search_path', 'public, extensions', false);

-- =============================================================================
-- 1. Extensions and enum types
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE TYPE public.acq_exit_strategy AS ENUM ('retail', 'wholesale_sold');
CREATE TYPE public.acq_purchase_stage AS ENUM ('sent_to_office', 'in_transit', 'awaiting_bos', 'need_to_stock_in', 'recon', 'frontline', 'pending_sale', 'sold', 'wholesale', 'arbitration', 'arbitration_complete', 'seller_unwind', 'demo');
CREATE TYPE public.acq_source_type AS ENUM ('auction', 'rental', 'private', 'dealer', 'other', 'wholesaler');
CREATE TYPE public.app_role AS ENUM ('platform_admin', 'group_admin', 'store_admin', 'owner_admin', 'store_viewer');
CREATE TYPE public.billing_interval AS ENUM ('monthly', 'annual');
CREATE TYPE public.billing_status AS ENUM ('none', 'trialing', 'active', 'past_due', 'canceled');
CREATE TYPE public.deal_status AS ENUM ('pending', 'delivered', 'closed', 'dead', 'unwound');
CREATE TYPE public.dealer_group_status AS ENUM ('pending', 'active', 'rejected', 'disabled');
CREATE TYPE public.finance_type AS ENUM ('prime', 'subprime', 'cash', 'lease', 'bulk_upload');
CREATE TYPE public.plan_tier AS ENUM ('log', 'analyze', 'advise');
CREATE TYPE public.trade_exit_strategy AS ENUM ('retail', 'wholesale', 'unknown');
CREATE TYPE public.trade_status AS ENUM ('no_trade', 'has_trade');
CREATE TYPE public.user_status AS ENUM ('invited', 'active', 'disabled', 'requested');

-- =============================================================================
-- 2. Tables (columns, defaults, NOT NULL). Keys and foreign keys follow below.
-- =============================================================================

CREATE TABLE public.acq_buyers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    dealer_group_id uuid NOT NULL,
    name text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.acq_purchase_reported (
    purchase_id uuid NOT NULL,
    reported_front_gross numeric(12,2),
    reported_back_gross numeric(12,2),
    pack_amount numeric(12,2),
    buy_fee numeric(12,2),
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.acq_purchases (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid,
    dealer_group_id uuid NOT NULL,
    stage acq_purchase_stage DEFAULT 'awaiting_bos'::acq_purchase_stage NOT NULL,
    is_incoming boolean DEFAULT true NOT NULL,
    stock_number text,
    vin text,
    vehicle_year integer,
    vehicle_make text,
    vehicle_model text,
    vehicle_trim text,
    color text,
    odometer integer,
    source_type acq_source_type DEFAULT 'other'::acq_source_type NOT NULL,
    auction_house text,
    seller_name text,
    sale_channel text,
    cr_grade text,
    cr_link text,
    carfax_status text,
    carfax_link text,
    purchase_date date,
    purchase_price numeric(12,2),
    auction_fees numeric(12,2),
    transport_cost numeric(12,2),
    recon_cost numeric(12,2),
    pack_amount numeric(12,2),
    purchase_mmr numeric(12,2),
    purchase_jd numeric(12,2),
    live_matched boolean DEFAULT false NOT NULL,
    live_cost numeric(12,2),
    live_mmr numeric(12,2),
    live_jd numeric(12,2),
    live_price numeric(12,2),
    live_pom numeric(8,2),
    live_srp integer,
    live_vdp integer,
    live_photo_count integer,
    live_age integer,
    live_synced_at timestamp with time zone,
    frozen_mmr numeric(12,2),
    frozen_jd numeric(12,2),
    frozen_at timestamp with time zone,
    sold_date date,
    sold_price numeric(12,2),
    front_gross numeric(12,2),
    back_gross numeric(12,2),
    total_gross numeric(12,2),
    wholesale_price numeric(12,2),
    arb_reason text,
    arb_outcome text,
    arb_resolved_at timestamp with time zone,
    notes text,
    created_by uuid,
    updated_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    exit_strategy text,
    buyer_id uuid,
    recon_estimate numeric(12,2),
    delivery_date date,
    recon_description_done boolean DEFAULT false NOT NULL,
    recon_merchandising_done boolean DEFAULT false NOT NULL,
    recon_frontline_done boolean DEFAULT false NOT NULL,
    frontline_date date,
    website_price numeric(12,2),
    next_store_profit numeric(12,2),
    has_trade boolean DEFAULT false NOT NULL,
    trade_stock_number text,
    trade_vin text,
    trade_year integer,
    trade_make text,
    trade_model text,
    trade_acv numeric(12,2),
    trade_allowance numeric(12,2),
    body_style text,
    drivetrain text,
    on_hold boolean DEFAULT false NOT NULL,
    transport_scheduled boolean DEFAULT false NOT NULL,
    retail_store_id uuid,
    retail_sold_date date,
    live_dsr integer
);

CREATE TABLE public.acq_stage_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    purchase_id uuid NOT NULL,
    from_stage acq_purchase_stage,
    to_stage acq_purchase_stage NOT NULL,
    actor_profile_id uuid,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.acquisition_source_departments (
    acquisition_source_id uuid NOT NULL,
    department_id uuid NOT NULL
);

CREATE TABLE public.acquisition_sources (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid,
    name text,
    is_demo boolean DEFAULT false,
    active boolean DEFAULT true
);

CREATE TABLE public.audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event text,
    user_id uuid,
    created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.deal_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    deal_id uuid NOT NULL,
    actor_user_id uuid,
    actor_profile_id uuid,
    event_type text NOT NULL,
    from_status deal_status,
    to_status deal_status,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.deal_flags (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    deal_id uuid NOT NULL,
    flag_type text NOT NULL,
    detail text,
    created_at timestamp with time zone DEFAULT now(),
    resolved_at timestamp with time zone
);

CREATE TABLE public.deal_import_batches (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    dealer_group_id uuid NOT NULL,
    store_id uuid NOT NULL,
    uploaded_by uuid,
    file_name text,
    status text DEFAULT 'pending_review'::text NOT NULL,
    row_count integer DEFAULT 0 NOT NULL,
    valid_count integer DEFAULT 0 NOT NULL,
    error_count integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    committed_at timestamp with time zone,
    unwound_at timestamp with time zone
);

CREATE TABLE public.deal_import_rows (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    batch_id uuid NOT NULL,
    row_number integer NOT NULL,
    raw jsonb DEFAULT '{}'::jsonb NOT NULL,
    normalized jsonb,
    resolved jsonb,
    errors text[] DEFAULT '{}'::text[] NOT NULL,
    warnings text[] DEFAULT '{}'::text[] NOT NULL,
    is_valid boolean DEFAULT false NOT NULL,
    deal_id uuid
);

CREATE TABLE public.deal_notes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    deal_id uuid,
    note text,
    created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.deal_salespeople (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    deal_id uuid,
    salesperson_id uuid,
    share_percent numeric DEFAULT 1.0
);

CREATE TABLE public.dealer_group_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    first_name text,
    last_name text,
    email text,
    phone text,
    dealer_group_name text,
    title text,
    number_of_stores integer,
    website text,
    status dealer_group_status DEFAULT 'pending'::dealer_group_status,
    created_at timestamp with time zone DEFAULT now(),
    notes text,
    requested_user_id uuid,
    dealer_group_id uuid,
    provisioned_at timestamp with time zone,
    activated_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    request_mode text DEFAULT 'new'::text NOT NULL
);

CREATE TABLE public.dealer_groups (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    plan plan_tier DEFAULT 'log'::plan_tier,
    is_demo boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT now(),
    website text,
    number_of_stores integer,
    status dealer_group_status DEFAULT 'pending'::dealer_group_status NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    acquire_enabled boolean DEFAULT false NOT NULL
);

CREATE TABLE public.deals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid,
    department_id uuid,
    customer_last_name text,
    sale_date date,
    stock_number text,
    vin text,
    vehicle_year integer,
    vehicle_make text,
    vehicle_model text,
    body_style text,
    drivetrain text,
    acquisition_source text,
    finance_type finance_type,
    front_profit numeric,
    back_profit numeric,
    age integer,
    sale_price numeric,
    odometer integer,
    status deal_status DEFAULT 'pending'::deal_status,
    is_demo boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT now(),
    "trim" text,
    color text,
    finance_manager_id uuid,
    entered_by uuid,
    list_price numeric(12,2),
    list_price_na boolean DEFAULT false NOT NULL,
    trade_status trade_status DEFAULT 'no_trade'::trade_status NOT NULL,
    msrp numeric(12,2),
    sale_mmr numeric(12,2),
    sale_jd numeric(12,2),
    sale_books_at timestamp with time zone,
    sale_books_source text,
    sale_books_manual boolean DEFAULT false NOT NULL,
    sale_pom numeric(8,2),
    list_price_source text,
    list_price_at date,
    sale_inv_disp text,
    list_price_entered numeric(12,2)
);

CREATE TABLE public.department_goals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    department_id uuid NOT NULL,
    year integer NOT NULL,
    month integer NOT NULL,
    volume_goal integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.department_makes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    department_id uuid NOT NULL,
    make text NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.departments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid,
    name text NOT NULL,
    is_demo boolean DEFAULT false,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    rolls_up_to_department_id uuid
);

CREATE TABLE public.finance_managers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid,
    name text,
    active boolean DEFAULT true,
    is_demo boolean DEFAULT false
);

CREATE TABLE public.inv_acq_tags (
    store_id uuid NOT NULL,
    stk text NOT NULL,
    source text NOT NULL,
    set_by uuid,
    set_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.inv_daily_metrics (
    store_id uuid NOT NULL,
    snapshot_date date NOT NULL,
    units integer DEFAULT 0 NOT NULL,
    avg_age numeric,
    over60 integer DEFAULT 0 NOT NULL,
    over90 integer DEFAULT 0 NOT NULL,
    full_photos integer DEFAULT 0 NOT NULL,
    no_ph integer DEFAULT 0 NOT NULL,
    stale integer DEFAULT 0 NOT NULL,
    no_price integer DEFAULT 0 NOT NULL,
    hot integer DEFAULT 0 NOT NULL,
    hot_cost numeric DEFAULT 0 NOT NULL,
    ttl_fail integer,
    retail_count integer DEFAULT 0 NOT NULL,
    subprime_count integer DEFAULT 0 NOT NULL
);

CREATE TABLE public.inv_movements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid NOT NULL,
    movement_date date NOT NULL,
    type text NOT NULL,
    stk text NOT NULL,
    veh text,
    age integer,
    cost numeric,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.inv_price_actions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid NOT NULL,
    action_date date NOT NULL,
    stk text NOT NULL,
    veh text,
    age integer,
    type text NOT NULL,
    price numeric,
    d_p numeric,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.inv_snapshots (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid NOT NULL,
    snapshot_date date NOT NULL,
    source_filename text,
    row_count integer,
    uploaded_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.inv_units (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    snapshot_id uuid NOT NULL,
    stk text NOT NULL,
    veh text,
    body text,
    age integer,
    ph integer,
    cost numeric,
    price numeric,
    pom numeric,
    dsr integer,
    srp integer,
    vdp integer,
    vr numeric,
    mmr numeric,
    jd numeric,
    pt text,
    disp text DEFAULT 'retail'::text NOT NULL,
    d_vdp numeric,
    d_srp numeric,
    d_p numeric,
    d_ph numeric,
    vin text,
    year integer,
    make text,
    model text,
    "trim" text,
    odometer integer,
    ctm_pct numeric,
    pt_align text,
    markup numeric,
    site_srp integer,
    site_vdp integer,
    bb_retail numeric,
    market_price numeric,
    raw jsonb,
    bb_avg_wholesale numeric
);

CREATE TABLE public.inv_write_down_bb_manual (
    store_id uuid NOT NULL,
    write_down_year integer NOT NULL,
    stk text NOT NULL,
    bb_avg_wholesale numeric NOT NULL,
    entered_on date NOT NULL,
    set_by uuid,
    set_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.inv_write_down_cohort (
    store_id uuid NOT NULL,
    write_down_year integer NOT NULL,
    stk text NOT NULL,
    vin text,
    veh_year integer,
    make text,
    model text,
    age integer,
    cost numeric,
    bb_avg_wholesale numeric,
    first_seen_date date NOT NULL,
    last_seen_date date NOT NULL,
    status text NOT NULL,
    sold_date date,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    disp text
);

CREATE TABLE public.price_bands (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    dealer_group_id uuid,
    min_price numeric,
    max_price numeric
);

CREATE TABLE public.profiles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text,
    role app_role DEFAULT 'store_admin'::app_role,
    dealer_group_id uuid,
    status user_status DEFAULT 'invited'::user_status,
    created_at timestamp with time zone DEFAULT now(),
    first_name text,
    last_name text,
    user_id uuid NOT NULL,
    phone text,
    onboarding_welcome_seen_at timestamp with time zone,
    onboarding_checklist jsonb DEFAULT '{}'::jsonb NOT NULL
);

CREATE TABLE public.profit_center_settings (
    dealer_group_id uuid NOT NULL,
    min_volume integer DEFAULT 3 NOT NULL,
    weight_front numeric DEFAULT 0.35 NOT NULL,
    weight_back numeric DEFAULT 0.25 NOT NULL,
    weight_turn numeric DEFAULT 0.25 NOT NULL,
    weight_trade numeric DEFAULT 0.15 NOT NULL,
    list_size integer DEFAULT 5 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.salespeople (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid,
    name text,
    is_demo boolean DEFAULT false,
    active boolean DEFAULT true
);

CREATE TABLE public.store_calendar_days (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid,
    date date,
    is_working_day boolean DEFAULT true,
    is_demo boolean DEFAULT false
);

CREATE TABLE public.stores (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    dealer_group_id uuid,
    name text NOT NULL,
    is_demo boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT now(),
    is_active boolean DEFAULT true NOT NULL,
    code text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    plan plan_tier DEFAULT 'log'::plan_tier NOT NULL,
    acquire_enabled boolean DEFAULT false NOT NULL,
    billing_interval billing_interval,
    billing_status billing_status DEFAULT 'none'::billing_status NOT NULL,
    trial_ends_at timestamp with time zone,
    current_period_end timestamp with time zone,
    bulk_import_window_ends_at timestamp with time zone,
    activation_fee_paid_at timestamp with time zone,
    monthly_price_cents integer DEFAULT 250000 NOT NULL
);

CREATE TABLE public.trades (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    deal_id uuid,
    stock_number text,
    year integer,
    make text,
    model text,
    acv numeric,
    allowance numeric,
    exit_strategy trade_exit_strategy,
    vin text
);

CREATE TABLE public.user_store_access (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    store_id uuid
);

CREATE TABLE public.vehicle_makes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    active boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.vehicle_models (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    make_id uuid NOT NULL,
    name text NOT NULL,
    active boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT now()
);

-- =============================================================================
-- 3. Primary keys, unique constraints and checks
-- =============================================================================

ALTER TABLE ONLY public.acq_buyers ADD CONSTRAINT acq_buyers_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.acq_purchase_reported ADD CONSTRAINT acq_purchase_reported_pkey PRIMARY KEY (purchase_id);
ALTER TABLE ONLY public.acq_purchases ADD CONSTRAINT acq_purchases_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.acq_stage_events ADD CONSTRAINT acq_stage_events_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.acquisition_source_departments ADD CONSTRAINT acquisition_source_departments_pkey PRIMARY KEY (acquisition_source_id, department_id);
ALTER TABLE ONLY public.acquisition_sources ADD CONSTRAINT acquisition_sources_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.audit_logs ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.deal_events ADD CONSTRAINT deal_events_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.deal_flags ADD CONSTRAINT deal_flags_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.deal_import_batches ADD CONSTRAINT deal_import_batches_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.deal_import_rows ADD CONSTRAINT deal_import_rows_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.deal_notes ADD CONSTRAINT deal_notes_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.deal_salespeople ADD CONSTRAINT deal_salespeople_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.dealer_group_requests ADD CONSTRAINT dealer_group_requests_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.dealer_groups ADD CONSTRAINT dealer_groups_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.deals ADD CONSTRAINT deals_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.department_goals ADD CONSTRAINT department_goals_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.department_makes ADD CONSTRAINT department_makes_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.departments ADD CONSTRAINT departments_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.finance_managers ADD CONSTRAINT finance_managers_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.inv_acq_tags ADD CONSTRAINT inv_acq_tags_pkey PRIMARY KEY (store_id, stk);
ALTER TABLE ONLY public.inv_daily_metrics ADD CONSTRAINT inv_daily_metrics_pkey PRIMARY KEY (store_id, snapshot_date);
ALTER TABLE ONLY public.inv_movements ADD CONSTRAINT inv_movements_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.inv_price_actions ADD CONSTRAINT inv_price_actions_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.inv_snapshots ADD CONSTRAINT inv_snapshots_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.inv_units ADD CONSTRAINT inv_units_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.inv_write_down_bb_manual ADD CONSTRAINT inv_write_down_bb_manual_pkey PRIMARY KEY (store_id, write_down_year, stk);
ALTER TABLE ONLY public.inv_write_down_cohort ADD CONSTRAINT inv_write_down_cohort_pkey PRIMARY KEY (store_id, write_down_year, stk);
ALTER TABLE ONLY public.price_bands ADD CONSTRAINT price_bands_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.profiles ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.profit_center_settings ADD CONSTRAINT profit_center_settings_pkey PRIMARY KEY (dealer_group_id);
ALTER TABLE ONLY public.salespeople ADD CONSTRAINT salespeople_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.store_calendar_days ADD CONSTRAINT store_calendar_days_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.stores ADD CONSTRAINT stores_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.trades ADD CONSTRAINT trades_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.user_store_access ADD CONSTRAINT user_store_access_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.vehicle_makes ADD CONSTRAINT vehicle_makes_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.vehicle_models ADD CONSTRAINT vehicle_models_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.deal_import_rows ADD CONSTRAINT deal_import_rows_batch_id_row_number_key UNIQUE (batch_id, row_number);
ALTER TABLE ONLY public.department_goals ADD CONSTRAINT department_goals_department_id_year_month_key UNIQUE (department_id, year, month);
ALTER TABLE ONLY public.department_makes ADD CONSTRAINT department_makes_department_id_make_key UNIQUE (department_id, make);
ALTER TABLE ONLY public.inv_snapshots ADD CONSTRAINT inv_snapshots_store_id_snapshot_date_key UNIQUE (store_id, snapshot_date);
ALTER TABLE ONLY public.inv_units ADD CONSTRAINT inv_units_snapshot_id_stk_key UNIQUE (snapshot_id, stk);
ALTER TABLE ONLY public.vehicle_makes ADD CONSTRAINT vehicle_makes_name_key UNIQUE (name);
ALTER TABLE ONLY public.vehicle_models ADD CONSTRAINT vehicle_models_make_id_name_key UNIQUE (make_id, name);

ALTER TABLE ONLY public.acq_purchases ADD CONSTRAINT acq_purchases_exit_strategy_check CHECK (((exit_strategy IS NULL) OR (exit_strategy = ANY (ARRAY['prime'::text, 'subprime'::text, 'cash'::text, 'wholesale'::text, 'internal_transfer'::text, 'arbitrated'::text, 'retail'::text, 'wholesale_sold'::text]))));
ALTER TABLE ONLY public.deal_events ADD CONSTRAINT deal_events_event_type_check CHECK ((event_type = ANY (ARRAY['created'::text, 'status_changed'::text])));
ALTER TABLE ONLY public.deal_flags ADD CONSTRAINT deal_flags_flag_type_check CHECK ((flag_type = ANY (ARRAY['make_dept_mismatch'::text, 'decoder_overridden'::text, 'decode_failed'::text, 'no_vin_at_close'::text, 'duplicate_vin'::text])));
ALTER TABLE ONLY public.deal_import_batches ADD CONSTRAINT deal_import_batches_status_check CHECK ((status = ANY (ARRAY['pending_review'::text, 'committed'::text, 'cancelled'::text, 'unwound'::text])));
ALTER TABLE ONLY public.deal_import_batches ADD CONSTRAINT deal_import_batches_store_group_check CHECK (true);
ALTER TABLE ONLY public.dealer_group_requests ADD CONSTRAINT dealer_group_requests_request_mode_check CHECK ((request_mode = ANY (ARRAY['new'::text, 'existing'::text])));
ALTER TABLE ONLY public.deals ADD CONSTRAINT deals_list_price_na_check CHECK ((((list_price_na = true) AND (list_price IS NULL)) OR (list_price_na = false)));
ALTER TABLE ONLY public.deals ADD CONSTRAINT deals_list_price_source_check CHECK (((list_price_source IS NULL) OR (list_price_source = ANY (ARRAY['inventory_snapshot'::text, 'manual'::text, 'missing'::text, 'legacy'::text]))));
ALTER TABLE ONLY public.deals ADD CONSTRAINT deals_sale_books_source_check CHECK (((sale_books_source IS NULL) OR (sale_books_source = ANY (ARRAY['inventory_snapshot'::text, 'acquire_frozen'::text, 'manual'::text]))));
ALTER TABLE ONLY public.deals ADD CONSTRAINT deals_sale_inv_disp_check CHECK (((sale_inv_disp IS NULL) OR (sale_inv_disp = ANY (ARRAY['retail'::text, 'subprime'::text, 'wholesale'::text]))));
ALTER TABLE ONLY public.department_goals ADD CONSTRAINT department_goals_month_check CHECK (((month >= 1) AND (month <= 12)));
ALTER TABLE ONLY public.inv_movements ADD CONSTRAINT inv_movements_type_check CHECK ((type = ANY (ARRAY['arrive'::text, 'exit'::text])));
ALTER TABLE ONLY public.inv_price_actions ADD CONSTRAINT inv_price_actions_type_check CHECK ((type = ANY (ARRAY['cut'::text, 'raise'::text])));
ALTER TABLE ONLY public.inv_write_down_cohort ADD CONSTRAINT inv_write_down_cohort_status_check CHECK ((status = ANY (ARRAY['in_stock'::text, 'sold'::text])));
ALTER TABLE ONLY public.profiles ADD CONSTRAINT profiles_user_id_matches_id CHECK ((user_id = id));
ALTER TABLE ONLY public.profit_center_settings ADD CONSTRAINT profit_center_settings_list_size_check CHECK ((list_size >= 1));
ALTER TABLE ONLY public.profit_center_settings ADD CONSTRAINT profit_center_settings_min_volume_check CHECK ((min_volume >= 1));
ALTER TABLE ONLY public.stores ADD CONSTRAINT stores_monthly_price_cents_check CHECK ((monthly_price_cents >= 0));

-- =============================================================================
-- 4. Foreign keys
-- =============================================================================

ALTER TABLE ONLY public.acq_buyers ADD CONSTRAINT acq_buyers_dealer_group_id_fkey FOREIGN KEY (dealer_group_id) REFERENCES dealer_groups(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.acq_purchase_reported ADD CONSTRAINT acq_purchase_reported_purchase_id_fkey FOREIGN KEY (purchase_id) REFERENCES acq_purchases(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.acq_purchases ADD CONSTRAINT acq_purchases_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES acq_buyers(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.acq_purchases ADD CONSTRAINT acq_purchases_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
ALTER TABLE ONLY public.acq_purchases ADD CONSTRAINT acq_purchases_dealer_group_id_fkey FOREIGN KEY (dealer_group_id) REFERENCES dealer_groups(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.acq_purchases ADD CONSTRAINT acq_purchases_retail_store_id_fkey FOREIGN KEY (retail_store_id) REFERENCES stores(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.acq_purchases ADD CONSTRAINT acq_purchases_store_id_fkey FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.acq_purchases ADD CONSTRAINT acq_purchases_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES profiles(id);
ALTER TABLE ONLY public.acq_stage_events ADD CONSTRAINT acq_stage_events_actor_profile_id_fkey FOREIGN KEY (actor_profile_id) REFERENCES profiles(id);
ALTER TABLE ONLY public.acq_stage_events ADD CONSTRAINT acq_stage_events_purchase_id_fkey FOREIGN KEY (purchase_id) REFERENCES acq_purchases(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.acquisition_source_departments ADD CONSTRAINT acquisition_source_departments_acquisition_source_id_fkey FOREIGN KEY (acquisition_source_id) REFERENCES acquisition_sources(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.acquisition_source_departments ADD CONSTRAINT acquisition_source_departments_department_id_fkey FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.acquisition_sources ADD CONSTRAINT acquisition_sources_store_id_fkey FOREIGN KEY (store_id) REFERENCES stores(id);
ALTER TABLE ONLY public.deal_events ADD CONSTRAINT deal_events_actor_profile_id_fkey FOREIGN KEY (actor_profile_id) REFERENCES profiles(id);
ALTER TABLE ONLY public.deal_events ADD CONSTRAINT deal_events_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES auth.users(id);
ALTER TABLE ONLY public.deal_events ADD CONSTRAINT deal_events_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES deals(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.deal_flags ADD CONSTRAINT deal_flags_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES deals(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.deal_import_batches ADD CONSTRAINT deal_import_batches_dealer_group_id_fkey FOREIGN KEY (dealer_group_id) REFERENCES dealer_groups(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.deal_import_batches ADD CONSTRAINT deal_import_batches_store_id_fkey FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.deal_import_batches ADD CONSTRAINT deal_import_batches_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES profiles(id);
ALTER TABLE ONLY public.deal_import_rows ADD CONSTRAINT deal_import_rows_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES deal_import_batches(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.deal_import_rows ADD CONSTRAINT deal_import_rows_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES deals(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.deal_notes ADD CONSTRAINT deal_notes_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES deals(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.deal_salespeople ADD CONSTRAINT deal_salespeople_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES deals(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.deal_salespeople ADD CONSTRAINT deal_salespeople_salesperson_id_fkey FOREIGN KEY (salesperson_id) REFERENCES salespeople(id);
ALTER TABLE ONLY public.dealer_group_requests ADD CONSTRAINT dealer_group_requests_dealer_group_id_fkey FOREIGN KEY (dealer_group_id) REFERENCES dealer_groups(id);
ALTER TABLE ONLY public.dealer_group_requests ADD CONSTRAINT dealer_group_requests_requested_user_id_fkey FOREIGN KEY (requested_user_id) REFERENCES auth.users(id);
ALTER TABLE ONLY public.deals ADD CONSTRAINT deals_department_id_fkey FOREIGN KEY (department_id) REFERENCES departments(id);
ALTER TABLE ONLY public.deals ADD CONSTRAINT deals_entered_by_fkey FOREIGN KEY (entered_by) REFERENCES auth.users(id);
ALTER TABLE ONLY public.deals ADD CONSTRAINT deals_finance_manager_id_fkey FOREIGN KEY (finance_manager_id) REFERENCES finance_managers(id);
ALTER TABLE ONLY public.deals ADD CONSTRAINT deals_store_id_fkey FOREIGN KEY (store_id) REFERENCES stores(id);
ALTER TABLE ONLY public.department_goals ADD CONSTRAINT department_goals_department_id_fkey FOREIGN KEY (department_id) REFERENCES departments(id);
ALTER TABLE ONLY public.department_makes ADD CONSTRAINT department_makes_department_id_fkey FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.departments ADD CONSTRAINT departments_rolls_up_to_department_id_fkey FOREIGN KEY (rolls_up_to_department_id) REFERENCES departments(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.departments ADD CONSTRAINT departments_store_id_fkey FOREIGN KEY (store_id) REFERENCES stores(id);
ALTER TABLE ONLY public.finance_managers ADD CONSTRAINT finance_managers_store_id_fkey FOREIGN KEY (store_id) REFERENCES stores(id);
ALTER TABLE ONLY public.inv_acq_tags ADD CONSTRAINT inv_acq_tags_set_by_fkey FOREIGN KEY (set_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.inv_acq_tags ADD CONSTRAINT inv_acq_tags_store_id_fkey FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.inv_daily_metrics ADD CONSTRAINT inv_daily_metrics_store_id_fkey FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.inv_movements ADD CONSTRAINT inv_movements_store_id_fkey FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.inv_price_actions ADD CONSTRAINT inv_price_actions_store_id_fkey FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.inv_snapshots ADD CONSTRAINT inv_snapshots_store_id_fkey FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.inv_snapshots ADD CONSTRAINT inv_snapshots_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.inv_units ADD CONSTRAINT inv_units_snapshot_id_fkey FOREIGN KEY (snapshot_id) REFERENCES inv_snapshots(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.inv_write_down_bb_manual ADD CONSTRAINT inv_write_down_bb_manual_set_by_fkey FOREIGN KEY (set_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.inv_write_down_bb_manual ADD CONSTRAINT inv_write_down_bb_manual_store_id_fkey FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.inv_write_down_cohort ADD CONSTRAINT inv_write_down_cohort_store_id_fkey FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.price_bands ADD CONSTRAINT price_bands_dealer_group_id_fkey FOREIGN KEY (dealer_group_id) REFERENCES dealer_groups(id);
ALTER TABLE ONLY public.profiles ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.profiles ADD CONSTRAINT profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.profit_center_settings ADD CONSTRAINT profit_center_settings_dealer_group_id_fkey FOREIGN KEY (dealer_group_id) REFERENCES dealer_groups(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.salespeople ADD CONSTRAINT salespeople_store_id_fkey FOREIGN KEY (store_id) REFERENCES stores(id);
ALTER TABLE ONLY public.store_calendar_days ADD CONSTRAINT store_calendar_days_store_id_fkey FOREIGN KEY (store_id) REFERENCES stores(id);
ALTER TABLE ONLY public.stores ADD CONSTRAINT stores_dealer_group_id_fkey FOREIGN KEY (dealer_group_id) REFERENCES dealer_groups(id);
ALTER TABLE ONLY public.trades ADD CONSTRAINT trades_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES deals(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.user_store_access ADD CONSTRAINT user_store_access_store_id_fkey FOREIGN KEY (store_id) REFERENCES stores(id);
ALTER TABLE ONLY public.user_store_access ADD CONSTRAINT user_store_access_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id);
ALTER TABLE ONLY public.vehicle_models ADD CONSTRAINT vehicle_models_make_id_fkey FOREIGN KEY (make_id) REFERENCES vehicle_makes(id) ON DELETE CASCADE;

-- =============================================================================
-- 5. Indexes (other than the ones behind primary keys / unique constraints)
-- =============================================================================

CREATE INDEX acq_buyers_dealer_group_id_idx ON public.acq_buyers USING btree (dealer_group_id);
CREATE INDEX acq_purchases_dealer_group_id_idx ON public.acq_purchases USING btree (dealer_group_id);
CREATE INDEX acq_purchases_retail_store_id_idx ON public.acq_purchases USING btree (retail_store_id) WHERE (retail_store_id IS NOT NULL);
CREATE INDEX acq_purchases_stage_idx ON public.acq_purchases USING btree (stage);
CREATE INDEX acq_purchases_stock_number_idx ON public.acq_purchases USING btree (store_id, stock_number);
CREATE INDEX acq_purchases_store_id_idx ON public.acq_purchases USING btree (store_id);
CREATE INDEX acq_purchases_vin_idx ON public.acq_purchases USING btree (store_id, vin);
CREATE INDEX acq_stage_events_purchase_id_idx ON public.acq_stage_events USING btree (purchase_id);
CREATE INDEX acquisition_source_departments_department_id_idx ON public.acquisition_source_departments USING btree (department_id);
CREATE INDEX deal_events_deal_id_created_at_idx ON public.deal_events USING btree (deal_id, created_at DESC);
CREATE INDEX deal_import_batches_group_id_idx ON public.deal_import_batches USING btree (dealer_group_id);
CREATE INDEX deal_import_batches_status_idx ON public.deal_import_batches USING btree (status);
CREATE INDEX deal_import_batches_store_id_idx ON public.deal_import_batches USING btree (store_id);
CREATE INDEX deal_import_rows_batch_id_idx ON public.deal_import_rows USING btree (batch_id);
CREATE INDEX deal_import_rows_deal_id_idx ON public.deal_import_rows USING btree (deal_id);
CREATE INDEX deal_notes_deal_id_idx ON public.deal_notes USING btree (deal_id);
CREATE INDEX deal_salespeople_deal_id_idx ON public.deal_salespeople USING btree (deal_id);
CREATE INDEX deal_salespeople_salesperson_id_idx ON public.deal_salespeople USING btree (salesperson_id);
CREATE INDEX dealer_group_requests_dealer_group_id_idx ON public.dealer_group_requests USING btree (dealer_group_id);
CREATE INDEX dealer_group_requests_requested_user_id_idx ON public.dealer_group_requests USING btree (requested_user_id);
CREATE INDEX dealer_groups_status_idx ON public.dealer_groups USING btree (status);
CREATE INDEX deals_list_price_missing_idx ON public.deals USING btree (store_id, sale_date) WHERE ((status = 'closed'::deal_status) AND (list_price_source = 'missing'::text));
CREATE INDEX deals_sale_books_missing_idx ON public.deals USING btree (store_id, sale_date) WHERE ((status = 'closed'::deal_status) AND ((sale_mmr IS NULL) OR (sale_jd IS NULL)));
CREATE INDEX deals_store_status_sale_date_idx ON public.deals USING btree (store_id, status, sale_date);
CREATE UNIQUE INDEX deals_store_stock_active_unique ON public.deals USING btree (store_id, lower(TRIM(BOTH FROM stock_number))) WHERE (status = ANY (ARRAY['pending'::deal_status, 'delivered'::deal_status, 'closed'::deal_status]));
CREATE INDEX departments_rolls_up_to_department_id_idx ON public.departments USING btree (rolls_up_to_department_id);
CREATE UNIQUE INDEX departments_store_name_unique_idx ON public.departments USING btree (store_id, lower(btrim(name)));
-- U&'\00A0' is a non-breaking space: names are matched with it treated as a normal space.
CREATE UNIQUE INDEX finance_managers_store_normalized_name_uidx ON public.finance_managers USING btree (store_id, lower(TRIM(BOTH FROM regexp_replace(replace(name, U&'\00A0'::text, ' '::text), '\s+'::text, ' '::text, 'g'::text))));
CREATE INDEX idx_deal_flags_deal ON public.deal_flags USING btree (deal_id);
CREATE INDEX idx_deal_flags_open ON public.deal_flags USING btree (flag_type) WHERE (resolved_at IS NULL);
CREATE INDEX idx_department_makes_dept ON public.department_makes USING btree (department_id);
CREATE INDEX idx_vehicle_models_make ON public.vehicle_models USING btree (make_id);
CREATE INDEX inv_daily_metrics_store_date_idx ON public.inv_daily_metrics USING btree (store_id, snapshot_date DESC);
CREATE INDEX inv_movements_store_date_idx ON public.inv_movements USING btree (store_id, movement_date DESC);
CREATE INDEX inv_price_actions_store_date_idx ON public.inv_price_actions USING btree (store_id, action_date DESC);
CREATE INDEX inv_snapshots_store_date_idx ON public.inv_snapshots USING btree (store_id, snapshot_date DESC);
CREATE INDEX inv_units_disp_idx ON public.inv_units USING btree (snapshot_id, disp);
CREATE INDEX inv_units_snapshot_idx ON public.inv_units USING btree (snapshot_id);
CREATE INDEX inv_units_stk_idx ON public.inv_units USING btree (stk);
CREATE INDEX inv_units_stk_key_idx ON public.inv_units USING btree (upper(TRIM(BOTH FROM stk)));
CREATE INDEX inv_write_down_cohort_store_year_status_idx ON public.inv_write_down_cohort USING btree (store_id, write_down_year, status);
CREATE UNIQUE INDEX profiles_user_id_unique ON public.profiles USING btree (user_id) WHERE (user_id IS NOT NULL);
CREATE UNIQUE INDEX salespeople_store_normalized_name_uidx ON public.salespeople USING btree (store_id, lower(TRIM(BOTH FROM regexp_replace(replace(name, U&'\00A0'::text, ' '::text), '\s+'::text, ' '::text, 'g'::text))));
CREATE UNIQUE INDEX store_calendar_days_store_id_date_unique ON public.store_calendar_days USING btree (store_id, date);
CREATE INDEX stores_acquire_enabled_idx ON public.stores USING btree (acquire_enabled) WHERE (acquire_enabled = true);
CREATE INDEX stores_billing_status_idx ON public.stores USING btree (billing_status);
CREATE INDEX stores_plan_idx ON public.stores USING btree (plan);
CREATE UNIQUE INDEX vehicle_models_make_name_lower_idx ON public.vehicle_models USING btree (make_id, lower(name));

-- =============================================================================
-- 6. Functions (bodies are not validated until first call; see SET above)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.accessible_store_ids()
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select s.id
  from public.stores s
  where (select public.is_platform_admin())
     or (
       s.is_active
       and coalesce(s.billing_status::text, 'none') <> 'canceled'
       and exists (
         select 1
         from public.dealer_groups g
         where g.id = s.dealer_group_id
           and g.is_active
           and g.status::text not in ('rejected', 'disabled')
       )
       and exists (
         select 1
         from public.profiles p
         where (p.user_id = (select auth.uid()) or p.id = (select auth.uid()))
           and p.status = 'active'
           and (
             (p.role = 'group_admin' and p.dealer_group_id = s.dealer_group_id)
             or exists (
               select 1
               from public.user_store_access usa
               where usa.store_id = s.id
                 and (usa.user_id = p.user_id or usa.user_id = p.id)
             )
           )
       )
     );
$function$
;

CREATE OR REPLACE FUNCTION public.can_mutate_store(p_store_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select
    public.has_store_access(p_store_id)
    and not exists (
      select 1
      from public.profiles p
      where (p.user_id = (select auth.uid()) or p.id = (select auth.uid()))
        and p.status = 'active'
        and p.role = 'store_viewer'
    );
$function$
;

CREATE OR REPLACE FUNCTION public.commit_deal_import_batch(p_batch_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_batch public.deal_import_batches%rowtype;
  v_store_group uuid;
  v_row record;
  v_deal_id uuid;
  v_norm jsonb;
  v_res jsonb;
  v_name text;
  v_id uuid;
  v_created int := 0;
  v_inserted int := 0;
  v_sp1_id uuid;
  v_sp2_id uuid;
  v_fm_id uuid;
  v_list_na boolean;
  v_list_price numeric(12,2);
  v_msrp numeric(12,2);
  v_status text;
  v_has_trade boolean;
  v_trade_complete boolean;
  v_has_trade_status boolean;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public.is_platform_admin() then
    raise exception 'Not authorized to commit import batches'
      using errcode = '42501';
  end if;

  select * into v_batch
  from public.deal_import_batches
  where id = p_batch_id
  for update;

  if not found then
    raise exception 'Import batch not found';
  end if;

  if v_batch.status <> 'pending_review' then
    raise exception 'Batch is not pending review (status=%)', v_batch.status;
  end if;

  if v_batch.error_count > 0 or v_batch.valid_count = 0 then
    raise exception 'Batch has validation errors or no valid rows';
  end if;

  select dealer_group_id into v_store_group
  from public.stores
  where id = v_batch.store_id;

  if v_store_group is null or v_store_group <> v_batch.dealer_group_id then
    raise exception 'Store does not belong to the batch dealer group';
  end if;

  if exists (
    select 1 from public.deal_import_rows
    where batch_id = p_batch_id and is_valid = false
  ) then
    raise exception 'Batch contains invalid rows';
  end if;

  v_has_trade_status := exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'deals' and column_name = 'trade_status'
  );

  for v_row in
    select * from public.deal_import_rows
    where batch_id = p_batch_id and is_valid = true
    order by row_number
  loop
    v_res := coalesce(v_row.resolved, '{}'::jsonb);

    if v_res ? 'create_salespeople' then
      for v_name in
        select jsonb_array_elements_text(v_res->'create_salespeople')
      loop
        if nullif(trim(v_name), '') is null then
          continue;
        end if;
        select id into v_id
        from public.salespeople
        where store_id = v_batch.store_id
          and lower(name) = lower(v_name)
        limit 1;
        if v_id is null then
          insert into public.salespeople (store_id, name, active)
          values (v_batch.store_id, v_name, true)
          returning id into v_id;
          v_created := v_created + 1;
        end if;
      end loop;
    end if;

    if v_res ? 'create_finance_manager' and nullif(v_res->>'create_finance_manager', '') is not null then
      v_name := v_res->>'create_finance_manager';
      select id into v_id
      from public.finance_managers
      where store_id = v_batch.store_id
        and lower(name) = lower(v_name)
      limit 1;
      if v_id is null then
        insert into public.finance_managers (store_id, name, active)
        values (v_batch.store_id, v_name, true);
        v_created := v_created + 1;
      end if;
    end if;

    if v_res ? 'create_acquisition_source' and nullif(v_res->>'create_acquisition_source', '') is not null then
      v_name := v_res->>'create_acquisition_source';
      select id into v_id
      from public.acquisition_sources
      where store_id = v_batch.store_id
        and lower(name) = lower(v_name)
      limit 1;
      if v_id is null then
        insert into public.acquisition_sources (store_id, name)
        values (v_batch.store_id, v_name);
        v_created := v_created + 1;
      end if;
    end if;
  end loop;

  for v_row in
    select * from public.deal_import_rows
    where batch_id = p_batch_id and is_valid = true
    order by row_number
  loop
    v_norm := v_row.normalized;
    v_res := coalesce(v_row.resolved, '{}'::jsonb);

    v_fm_id := null;
    if nullif(v_res->>'finance_manager_id', '') is not null then
      v_fm_id := (v_res->>'finance_manager_id')::uuid;
    elsif nullif(trim(coalesce(v_norm->>'finance_manager', '')), '') is not null then
      select id into v_fm_id
      from public.finance_managers
      where store_id = v_batch.store_id
        and lower(name) = lower(v_norm->>'finance_manager')
      limit 1;
      if v_fm_id is null then
        raise exception 'Row %: finance manager % not found', v_row.row_number, v_norm->>'finance_manager';
      end if;
    end if;

    v_sp1_id := null;
    v_sp2_id := null;
    if nullif(v_res->>'salesperson_1_id', '') is not null then
      v_sp1_id := (v_res->>'salesperson_1_id')::uuid;
    elsif nullif(trim(coalesce(v_norm->>'salesperson_1', '')), '') is not null then
      select id into v_sp1_id
      from public.salespeople
      where store_id = v_batch.store_id
        and lower(name) = lower(v_norm->>'salesperson_1')
      limit 1;
      if v_sp1_id is null then
        raise exception 'Row %: salesperson % not found', v_row.row_number, v_norm->>'salesperson_1';
      end if;
    end if;

    if nullif(v_norm->>'salesperson_2', '') is not null then
      if nullif(v_res->>'salesperson_2_id', '') is not null then
        v_sp2_id := (v_res->>'salesperson_2_id')::uuid;
      else
        select id into v_sp2_id
        from public.salespeople
        where store_id = v_batch.store_id
          and lower(name) = lower(v_norm->>'salesperson_2')
        limit 1;
      end if;
      if v_sp2_id is null then
        raise exception 'Row %: salesperson % not found', v_row.row_number, v_norm->>'salesperson_2';
      end if;
    end if;

    v_list_na := coalesce((v_norm->>'list_price_na')::boolean, false);
    if v_list_na then
      v_list_price := null;
    elsif nullif(v_norm->>'list_price', '') is null then
      v_list_price := null;
    else
      v_list_price := (v_norm->>'list_price')::numeric;
    end if;

    if nullif(v_norm->>'msrp', '') is null then
      v_msrp := null;
    else
      v_msrp := (v_norm->>'msrp')::numeric;
    end if;

    v_status := lower(coalesce(v_norm->>'status', 'pending'));
    if v_status not in ('pending', 'closed') then
      v_status := 'pending';
    end if;

    v_has_trade := lower(coalesce(v_norm->>'has_trade', 'no')) in ('yes', 'y', 'true', '1');
    v_trade_complete := coalesce((v_norm->>'trade_complete')::boolean, false);

    if v_has_trade_status then
      insert into public.deals (
        store_id, department_id, status, trade_status, customer_last_name, sale_date,
        stock_number, vehicle_year, vehicle_make, vehicle_model, vin, trim, color,
        body_style, drivetrain, odometer, age, acquisition_source, finance_type,
        finance_manager_id, front_profit, back_profit, sale_price, list_price,
        list_price_na, msrp, entered_by
      ) values (
        v_batch.store_id,
        (v_res->>'department_id')::uuid,
        v_status::deal_status,
        case when v_has_trade then 'has_trade'::trade_status else 'no_trade'::trade_status end,
        nullif(trim(coalesce(v_norm->>'customer_last_name', '')), ''),
        (v_norm->>'sale_date')::date,
        v_norm->>'stock_number',
        (v_norm->>'vehicle_year')::integer,
        v_norm->>'vehicle_make',
        v_norm->>'vehicle_model',
        nullif(trim(coalesce(v_norm->>'vin', '')), ''),
        nullif(trim(coalesce(v_norm->>'trim', '')), ''),
        nullif(trim(coalesce(v_norm->>'color', '')), ''),
        nullif(trim(coalesce(v_norm->>'body_style', '')), ''),
        nullif(trim(coalesce(v_norm->>'drivetrain', '')), ''),
        case when nullif(v_norm->>'odometer', '') is null then null else (v_norm->>'odometer')::integer end,
        case when nullif(v_norm->>'age', '') is null then null else (v_norm->>'age')::integer end,
        nullif(trim(coalesce(v_norm->>'acquisition_source', '')), ''),
        case
          when nullif(trim(coalesce(v_norm->>'finance_type', '')), '') is null then null
          else (lower(v_norm->>'finance_type'))::finance_type
        end,
        v_fm_id,
        case when nullif(v_norm->>'front_profit', '') is null then null else (v_norm->>'front_profit')::numeric end,
        case when nullif(v_norm->>'back_profit', '') is null then null else (v_norm->>'back_profit')::numeric end,
        case when nullif(v_norm->>'sale_price', '') is null then null else (v_norm->>'sale_price')::numeric end,
        v_list_price,
        v_list_na,
        v_msrp,
        v_batch.uploaded_by
      )
      returning id into v_deal_id;
    else
      insert into public.deals (
        store_id, department_id, status, customer_last_name, sale_date,
        stock_number, vehicle_year, vehicle_make, vehicle_model, vin, trim, color,
        body_style, drivetrain, odometer, age, acquisition_source, finance_type,
        finance_manager_id, front_profit, back_profit, sale_price, list_price,
        list_price_na, msrp, entered_by
      ) values (
        v_batch.store_id,
        (v_res->>'department_id')::uuid,
        v_status::deal_status,
        nullif(trim(coalesce(v_norm->>'customer_last_name', '')), ''),
        (v_norm->>'sale_date')::date,
        v_norm->>'stock_number',
        (v_norm->>'vehicle_year')::integer,
        v_norm->>'vehicle_make',
        v_norm->>'vehicle_model',
        nullif(trim(coalesce(v_norm->>'vin', '')), ''),
        nullif(trim(coalesce(v_norm->>'trim', '')), ''),
        nullif(trim(coalesce(v_norm->>'body_style', '')), ''),
        nullif(trim(coalesce(v_norm->>'drivetrain', '')), ''),
        case when nullif(v_norm->>'odometer', '') is null then null else (v_norm->>'odometer')::integer end,
        case when nullif(v_norm->>'age', '') is null then null else (v_norm->>'age')::integer end,
        nullif(trim(coalesce(v_norm->>'acquisition_source', '')), ''),
        case
          when nullif(trim(coalesce(v_norm->>'finance_type', '')), '') is null then null
          else (lower(v_norm->>'finance_type'))::finance_type
        end,
        v_fm_id,
        case when nullif(v_norm->>'front_profit', '') is null then null else (v_norm->>'front_profit')::numeric end,
        case when nullif(v_norm->>'back_profit', '') is null then null else (v_norm->>'back_profit')::numeric end,
        case when nullif(v_norm->>'sale_price', '') is null then null else (v_norm->>'sale_price')::numeric end,
        v_list_price,
        v_list_na,
        v_msrp,
        v_batch.uploaded_by
      )
      returning id into v_deal_id;
    end if;

    update public.deal_import_rows
    set deal_id = v_deal_id
    where id = v_row.id;

    if v_sp1_id is not null and nullif(v_norm->>'salesperson_1_share', '') is not null then
      insert into public.deal_salespeople (deal_id, salesperson_id, share_percent)
      values (v_deal_id, v_sp1_id, (v_norm->>'salesperson_1_share')::numeric);

      if v_sp2_id is not null and nullif(v_norm->>'salesperson_2_share', '') is not null then
        insert into public.deal_salespeople (deal_id, salesperson_id, share_percent)
        values (v_deal_id, v_sp2_id, (v_norm->>'salesperson_2_share')::numeric);
      end if;
    end if;

    if v_has_trade and v_trade_complete then
      insert into public.trades (
        deal_id, stock_number, year, make, model, acv, allowance, exit_strategy, vin
      ) values (
        v_deal_id,
        nullif(trim(coalesce(v_norm->>'trade_stock_number', '')), ''),
        case when nullif(v_norm->>'trade_year', '') is null then null else (v_norm->>'trade_year')::integer end,
        nullif(trim(coalesce(v_norm->>'trade_make', '')), ''),
        nullif(trim(coalesce(v_norm->>'trade_model', '')), ''),
        case when nullif(v_norm->>'trade_acv', '') is null then null else (v_norm->>'trade_acv')::numeric end,
        case when nullif(v_norm->>'trade_allowance', '') is null then null else (v_norm->>'trade_allowance')::numeric end,
        case
          when nullif(trim(coalesce(v_norm->>'trade_exit_strategy', '')), '') is null then null
          else (lower(v_norm->>'trade_exit_strategy'))::trade_exit_strategy
        end,
        nullif(trim(coalesce(v_norm->>'trade_vin', '')), '')
      );
    end if;

    if nullif(trim(coalesce(v_norm->>'notes', '')), '') is not null then
      insert into public.deal_notes (deal_id, note)
      values (v_deal_id, trim(v_norm->>'notes'));
    end if;

    v_inserted := v_inserted + 1;
  end loop;

  update public.deal_import_batches
  set status = 'committed',
      committed_at = now()
  where id = p_batch_id;

  return jsonb_build_object(
    'batch_id', p_batch_id,
    'inserted', v_inserted,
    'created_refs', v_created
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.current_profile_id()
 RETURNS uuid
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select id
  from public.profiles
  where user_id = auth.uid() or id = auth.uid()
  limit 1;
$function$
;

CREATE OR REPLACE FUNCTION public.deal_salespeople_require_same_store()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.salesperson_id is not null and not exists (
    select 1
    from public.deals d
    join public.salespeople sp on sp.id = new.salesperson_id
    where d.id = new.deal_id and sp.store_id = d.store_id
  ) then
    raise exception 'Salesperson does not belong to this deal''s store' using errcode = '23514';
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.deals_inventory_pricing()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_used boolean;
  v_enforced boolean;
  v_privileged boolean;
  v_csv_price numeric;
  v_manual_edit boolean := false;
  v_resolve boolean;
  r record;
begin
  select public.is_preowned_department(dept.name)
    into v_used
  from public.departments dept
  where dept.id = new.department_id;

  if not coalesce(v_used, false)
     or not public.store_has_inventory_coverage(new.store_id, new.sale_date) then
    new.list_price_source := 'legacy';
    new.list_price_at := null;
    new.sale_inv_disp := null;
    return new;
  end if;

  v_enforced := coalesce(new.sale_date, current_date) >= public.list_price_enforced_from();

  -- No JWT (migrations, SQL editor) or service role = trusted server context.
  v_privileged := coalesce((select auth.role()), 'service_role') = 'service_role'
    or public.is_platform_admin();

  if tg_op = 'INSERT' then
    v_csv_price := case when v_privileged then new.list_price end;
    new.list_price_entered := coalesce(new.list_price_entered, new.list_price);
    new.list_price_at := null;
    new.sale_inv_disp := null;
    if v_enforced then
      new.list_price := null;
      new.list_price_na := false;
      new.list_price_source := null;
    else
      new.list_price_source := 'legacy';
    end if;
  elsif v_privileged
        and new.list_price_source = 'manual'
        and (old.list_price_source is distinct from 'manual'
             or new.list_price is distinct from old.list_price) then
    v_manual_edit := true;
    new.list_price_na := new.list_price is null;
    new.list_price_at := null;
  elsif v_privileged
        and new.list_price_source is null
        and old.list_price_source is not null then
    -- Admin requested revert to inventory; resolved below when closed.
    new.list_price := old.list_price;
    new.list_price_na := old.list_price_na;
  elsif not v_enforced
        and coalesce(old.list_price_source, 'legacy') in ('legacy', 'missing') then
    -- Pre-cutoff deal not locked from inventory: typed list price allowed.
    new.list_price_source := 'legacy';
    new.list_price_at := null;
    new.list_price_entered := coalesce(old.list_price_entered, new.list_price);
  else
    new.list_price := old.list_price;
    new.list_price_na := old.list_price_na;
    new.list_price_source := old.list_price_source;
    new.list_price_at := old.list_price_at;
    new.sale_inv_disp := old.sale_inv_disp;
    new.list_price_entered := old.list_price_entered;
  end if;

  if new.status is distinct from 'closed' then
    return new;
  end if;

  v_resolve := coalesce(new.list_price_source, '') <> 'manual'
    and (
      tg_op = 'INSERT'
      or old.status is distinct from 'closed'
      or new.stock_number is distinct from old.stock_number
      or new.sale_date is distinct from old.sale_date
      or new.store_id is distinct from old.store_id
      or new.department_id is distinct from old.department_id
      or new.list_price_source is null
      or new.list_price_source = 'legacy'
    );

  if not v_resolve and not (v_manual_edit or new.sale_inv_disp is null) then
    return new;
  end if;

  select * into r
  from public.resolve_inventory_pricing(new.store_id, new.stock_number, new.sale_date);

  if r.snapshot_date is not null then
    new.sale_inv_disp := r.disp;
    if not coalesce(new.sale_books_manual, false) and r.pom is not null then
      new.sale_pom := r.pom;
    end if;
  end if;

  if not v_resolve then
    return new;
  end if;

  if r.list_price is not null then
    new.list_price := r.list_price;
    new.list_price_na := false;
    new.list_price_source := 'inventory_snapshot';
    new.list_price_at := r.price_snapshot_date;
  elsif v_csv_price is not null then
    new.list_price := v_csv_price;
    new.list_price_na := false;
    new.list_price_source := 'manual';
    new.list_price_at := null;
  elsif not v_enforced then
    new.list_price_source := 'legacy';
    new.list_price_at := null;
  else
    new.list_price := null;
    new.list_price_na := true;
    new.list_price_source := 'missing';
    new.list_price_at := r.snapshot_date;
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.deals_require_active_department()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'UPDATE' and new.department_id is not distinct from old.department_id then
    return new;
  end if;

  if exists (
    select 1
    from public.departments d
    where d.id = new.department_id
      and not d.is_active
  ) then
    raise exception 'This department is inactive. Choose an active department.'
      using errcode = 'P0001';
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.deals_require_same_store_refs()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.department_id is not null and not exists (
    select 1 from public.departments d where d.id = new.department_id and d.store_id = new.store_id
  ) then
    raise exception 'Department does not belong to this store' using errcode = '23514';
  end if;
  if new.finance_manager_id is not null and not exists (
    select 1 from public.finance_managers f where f.id = new.finance_manager_id and f.store_id = new.store_id
  ) then
    raise exception 'F&I manager does not belong to this store' using errcode = '23514';
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.deals_set_entered_by()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if coalesce(auth.role(), '') = 'authenticated' and auth.uid() is not null then
    new.entered_by := auth.uid();
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.departments_guard_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if exists (
    select 1
    from public.stores s
    join public.dealer_groups g on g.id = s.dealer_group_id
    where s.id = old.store_id
      and (g.status = 'active' or g.is_active)
  ) then
    raise exception 'Departments cannot be deleted once an auto group is live. Deactivate the department instead.'
      using errcode = 'P0001';
  end if;
  return old;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.departments_guard_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'UPDATE' and new.store_id is distinct from old.store_id then
    raise exception 'A department cannot be moved to a different store.'
      using errcode = 'P0001';
  end if;

  if btrim(coalesce(new.name, '')) = '' then
    raise exception 'Department name is required.' using errcode = 'P0001';
  end if;

  if tg_op = 'UPDATE' and old.is_active and not new.is_active and exists (
    select 1
    from public.departments child
    where child.rolls_up_to_department_id = new.id
      and child.is_active
  ) then
    raise exception 'Deactivate or move the departments that roll up to this one first.'
      using errcode = 'P0001';
  end if;

  if new.is_active and new.rolls_up_to_department_id is not null and exists (
    select 1
    from public.departments parent
    where parent.id = new.rolls_up_to_department_id
      and not parent.is_active
  ) then
    raise exception 'An active department cannot roll up to an inactive department.'
      using errcode = 'P0001';
  end if;

  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.departments_validate_rollup()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  parent_store uuid;
  parent_rollup uuid;
begin
  if new.rolls_up_to_department_id is null then
    return new;
  end if;

  if new.id is not null and new.rolls_up_to_department_id = new.id then
    raise exception 'department cannot roll up to itself';
  end if;

  select d.store_id, d.rolls_up_to_department_id
    into parent_store, parent_rollup
  from public.departments d
  where d.id = new.rolls_up_to_department_id;

  if not found then
    raise exception 'rollup parent department not found';
  end if;

  if parent_store is distinct from new.store_id then
    raise exception 'rollup parent must belong to the same store';
  end if;

  if parent_rollup is not null then
    raise exception 'rollup is one level only';
  end if;

  if exists (
    select 1
    from public.departments child
    where child.rolls_up_to_department_id = new.id
  ) and new.rolls_up_to_department_id is not null then
    raise exception 'cannot roll up a department that other departments roll up to';
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.ensure_vehicle_model(p_make_id uuid, p_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_name text;
  v_id uuid;
  v_existing text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  if not public.is_platform_admin() and not exists (
    select 1 from public.profiles p
    where (p.user_id = auth.uid() or p.id = auth.uid())
      and p.status = 'active'
      and p.role in ('group_admin', 'store_admin')
  ) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.vehicle_makes
    where id = p_make_id and active
  ) then
    raise exception 'unknown make';
  end if;

  v_name := trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  if char_length(v_name) < 1 or char_length(v_name) > 48 then
    raise exception 'invalid model name';
  end if;
  if v_name ~ '[^[:alnum:][:space:]\-\.\&/]' then
    raise exception 'invalid model name';
  end if;

  if exists (
    select 1
    from public.vehicle_models mo
    where mo.make_id <> p_make_id
      and lower(mo.name) = lower(v_name)
      and mo.active
  ) then
    raise exception 'model belongs to another make';
  end if;

  select mo.id, mo.name
    into v_id, v_existing
  from public.vehicle_models mo
  where mo.make_id = p_make_id
    and lower(mo.name) = lower(v_name)
  limit 1;

  if v_id is not null then
    return jsonb_build_object('id', v_id, 'name', v_existing);
  end if;

  begin
    insert into public.vehicle_models (make_id, name, active)
    values (p_make_id, v_name, true)
    returning id, name into v_id, v_existing;
  exception
    when unique_violation then
      select mo.id, mo.name
        into v_id, v_existing
      from public.vehicle_models mo
      where mo.make_id = p_make_id
        and lower(mo.name) = lower(v_name)
      limit 1;
  end;

  return jsonb_build_object('id', v_id, 'name', v_existing);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.has_store_access(p_store_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select p_store_id in (select public.accessible_store_ids());
$function$
;

CREATE OR REPLACE FUNCTION public.is_owner_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE (p.user_id = (SELECT auth.uid()) OR p.id = (SELECT auth.uid()))
      AND p.role = 'owner_admin'
      AND p.status = 'active'
      AND COALESCE((SELECT auth.jwt()->>'aal'), 'aal1') = 'aal2'
  );
$function$
;

CREATE OR REPLACE FUNCTION public.is_platform_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1
    from public.profiles p
    where (p.user_id = (select auth.uid()) or p.id = (select auth.uid()))
      and p.status = 'active'
      and p.role in ('platform_admin', 'owner_admin')
      and coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2'
  );
$function$
;

CREATE OR REPLACE FUNCTION public.is_preowned_department(p_name text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  select coalesce(
    p_name ~* 'used|pre-?owned|preowned|cpo|certified'
    and not (p_name ~* '^\s*f\s*&\s*i\s*$|^\s*fi\s*$|finance'),
    false
  );
$function$
;

CREATE OR REPLACE FUNCTION public.list_price_enforced_from()
 RETURNS date
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$ select date '2026-10-01' $function$
;

CREATE OR REPLACE FUNCTION public.log_deal_created()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_actor_user uuid;
  v_profile_id uuid;
begin
  v_actor_user := coalesce(auth.uid(), NEW.entered_by);
  v_profile_id := public.current_profile_id();
  if v_profile_id is null and v_actor_user is not null then
    select p.id
      into v_profile_id
    from public.profiles p
    where p.user_id = v_actor_user
       or p.id = v_actor_user
    limit 1;
  end if;

  insert into public.deal_events (
    deal_id, actor_user_id, actor_profile_id, event_type,
    from_status, to_status, metadata, created_at
  ) values (
    NEW.id, v_actor_user, v_profile_id, 'created',
    null, NEW.status, '{}'::jsonb, coalesce(NEW.created_at, now())
  );

  return NEW;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.log_deal_status_changed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if OLD.status is distinct from NEW.status then
    insert into public.deal_events (
      deal_id,
      actor_user_id,
      actor_profile_id,
      event_type,
      from_status,
      to_status,
      metadata
    ) values (
      NEW.id,
      auth.uid(),
      public.current_profile_id(),
      'status_changed',
      OLD.status,
      NEW.status,
      '{}'::jsonb
    );
  end if;

  return NEW;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.profiles_protect_privileged_columns()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_api_role text := coalesce(auth.role(), '');
begin
  -- Trusted: the app server (service_role key), and direct database sessions
  -- (SQL editor, migrations). API requests always carry a JWT role, and they connect
  -- as "authenticator", so they never match the second branch.
  if v_api_role = 'service_role'
     or (v_api_role = '' and session_user <> 'authenticator') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    raise exception 'Profiles can only be created by the DealerACQ server'
      using errcode = '42501';
  end if;

  -- Non-privileged edits (name, phone, onboarding fields...) are always allowed
  -- (RLS still decides whose row you may update).
  if new.id is not distinct from old.id
     and new.user_id is not distinct from old.user_id
     and new.email is not distinct from old.email
     and new.role is not distinct from old.role
     and new.status is not distinct from old.status
     and new.dealer_group_id is not distinct from old.dealer_group_id
     and new.created_at is not distinct from old.created_at
  then
    return new;
  end if;

  -- Owner admin access: never changeable through the API, by anyone.
  if old.role = 'owner_admin' or new.role = 'owner_admin' then
    raise exception 'Owner admin access can only be changed directly in the database'
      using errcode = '42501';
  end if;

  -- Platform admin accounts: only an owner admin (with MFA) may change them.
  if old.role = 'platform_admin' or new.role = 'platform_admin' then
    if public.is_owner_admin() then
      return new;
    end if;
    raise exception 'Only an owner admin can change platform admin accounts'
      using errcode = '42501';
  end if;

  -- Everyone else: platform staff (with MFA) may manage auto-group users.
  if public.is_platform_admin() then
    return new;
  end if;

  raise exception 'Not allowed to change protected profile fields'
    using errcode = '42501';
end;
$function$
;

CREATE OR REPLACE FUNCTION public.profit_center_deal_bundle(p_store_ids uuid[], p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_store_ids uuid[];
  v_result jsonb;
begin
  if p_store_ids is null or cardinality(p_store_ids) = 0 then
    return jsonb_build_object(
      'deals', '[]'::jsonb,
      'trades', '[]'::jsonb,
      'deal_salespeople', '[]'::jsonb
    );
  end if;

  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'invalid date range';
  end if;

  select coalesce(array_agg(s.id), '{}'::uuid[])
  into v_store_ids
  from unnest(p_store_ids) as s(id)
  where public.has_store_access(s.id);

  if cardinality(v_store_ids) = 0 then
    return jsonb_build_object(
      'deals', '[]'::jsonb,
      'trades', '[]'::jsonb,
      'deal_salespeople', '[]'::jsonb
    );
  end if;

  with closed_deals as (
    select
      d.id,
      d.sale_date,
      d.store_id,
      d.department_id,
      d.vehicle_year,
      d.vehicle_make,
      d.vehicle_model,
      d.trim,
      d.stock_number,
      d.body_style,
      d.acquisition_source,
      d.finance_type,
      d.front_profit,
      d.back_profit,
      d.sale_price,
      d.list_price,
      coalesce(d.list_price_na, false) as list_price_na,
      d.age,
      d.odometer
    from public.deals d
    where d.store_id = any (v_store_ids)
      and d.status = 'closed'
      and d.sale_date >= p_from
      and d.sale_date <= p_to
    order by d.sale_date asc
  )
  select jsonb_build_object(
    'deals',
      coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'id', cd.id,
              'sale_date', cd.sale_date,
              'store_id', cd.store_id,
              'department_id', cd.department_id,
              'vehicle_year', cd.vehicle_year,
              'vehicle_make', cd.vehicle_make,
              'vehicle_model', cd.vehicle_model,
              'trim', cd.trim,
              'stock_number', cd.stock_number,
              'body_style', cd.body_style,
              'acquisition_source', cd.acquisition_source,
              'finance_type', cd.finance_type,
              'front_profit', cd.front_profit,
              'back_profit', cd.back_profit,
              'sale_price', cd.sale_price,
              'list_price', cd.list_price,
              'list_price_na', cd.list_price_na,
              'age', cd.age,
              'odometer', cd.odometer
            )
            order by cd.sale_date asc
          )
          from closed_deals cd
        ),
        '[]'::jsonb
      ),
    'trades',
      coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'deal_id', t.deal_id,
              'acv', t.acv,
              'allowance', t.allowance
            )
          )
          from public.trades t
          where t.deal_id in (select cd.id from closed_deals cd)
        ),
        '[]'::jsonb
      ),
    'deal_salespeople',
      coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'deal_id', ds.deal_id,
              'salesperson_id', ds.salesperson_id,
              'share_percent', ds.share_percent
            )
          )
          from public.deal_salespeople ds
          where ds.deal_id in (select cd.id from closed_deals cd)
        ),
        '[]'::jsonb
      )
  )
  into v_result;

  return v_result;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.resolve_inventory_pricing(p_store_id uuid, p_stock_number text, p_sale_date date DEFAULT NULL::date)
 RETURNS TABLE(list_price numeric, pom numeric, disp text, snapshot_date date, price_snapshot_date date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with candidates as (
    select
      u.price,
      u.pom,
      u.disp,
      s.snapshot_date,
      s.snapshot_date <= coalesce(p_sale_date, current_date) as on_or_before
    from public.inv_units u
    join public.inv_snapshots s on s.id = u.snapshot_id
    where s.store_id = p_store_id
      and trim(coalesce(p_stock_number, '')) <> ''
      and upper(trim(u.stk)) = upper(trim(p_stock_number))
      and ((select auth.uid()) is null or public.has_store_access(p_store_id))
  ),
  ranked as (
    select
      c.*,
      row_number() over (
        order by
          c.on_or_before desc,
          case when c.on_or_before then c.snapshot_date end desc nulls last,
          c.snapshot_date asc
      ) as rn
    from candidates c
  ),
  latest as (
    select * from ranked where rn = 1
  ),
  priced as (
    select * from ranked where price is not null order by rn limit 1
  )
  select
    p.price,
    l.pom,
    case lower(trim(coalesce(l.disp, '')))
      when 'subprime' then 'subprime'
      when 'wholesale' then 'wholesale'
      else 'retail'
    end,
    l.snapshot_date,
    p.snapshot_date
  from latest l
  left join priced p on true;
$function$
;

CREATE OR REPLACE FUNCTION public.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.store_has_inventory_coverage(p_store_id uuid, p_on date)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.inv_snapshots s
    where s.store_id = p_store_id
      and s.snapshot_date <= coalesce(p_on, current_date)
      and ((select auth.uid()) is null or public.has_store_access(p_store_id))
  );
$function$
;

CREATE OR REPLACE FUNCTION public.sync_dealer_group_plan_cache(p_group_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_plan public.plan_tier;
  v_acquire boolean;
begin
  select
    case
      when bool_or(s.plan = 'analyze'::public.plan_tier) then 'analyze'::public.plan_tier
      else 'log'::public.plan_tier
    end,
    coalesce(bool_or(s.acquire_enabled), false)
  into v_plan, v_acquire
  from public.stores s
  where s.dealer_group_id = p_group_id
    and s.is_active = true;

  if v_plan is null then
    v_plan := 'log'::public.plan_tier;
  end if;
  if v_acquire is null then
    v_acquire := false;
  end if;

  update public.dealer_groups
  set
    plan = v_plan,
    acquire_enabled = v_acquire,
    updated_at = now()
  where id = p_group_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.unwind_deal_import_batch(p_batch_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_batch public.deal_import_batches%rowtype;
  v_deal_ids uuid[];
  v_deleted int := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public.is_platform_admin() then
    raise exception 'Not authorized to unwind import batches'
      using errcode = '42501';
  end if;

  select * into v_batch
  from public.deal_import_batches
  where id = p_batch_id
  for update;

  if not found then
    raise exception 'Import batch not found';
  end if;

  if v_batch.status <> 'committed' then
    raise exception 'Only committed batches can be unwound (status=%)', v_batch.status;
  end if;

  select coalesce(array_agg(deal_id) filter (where deal_id is not null), '{}'::uuid[])
  into v_deal_ids
  from public.deal_import_rows
  where batch_id = p_batch_id
    and is_valid = true;

  if coalesce(cardinality(v_deal_ids), 0) = 0 then
    select coalesce(array_agg(d.id), '{}'::uuid[])
    into v_deal_ids
    from public.deal_import_rows r
    join public.deals d
      on d.store_id = v_batch.store_id
     and lower(d.stock_number) = lower(nullif(trim(coalesce(r.normalized->>'stock_number', '')), ''))
    where r.batch_id = p_batch_id
      and r.is_valid = true
      and nullif(trim(coalesce(r.normalized->>'stock_number', '')), '') is not null;
  end if;

  if coalesce(cardinality(v_deal_ids), 0) > 0 then
    delete from public.trades where deal_id = any (v_deal_ids);
    delete from public.deal_notes where deal_id = any (v_deal_ids);
    delete from public.deals
    where id = any (v_deal_ids)
      and store_id = v_batch.store_id;
    get diagnostics v_deleted = row_count;
  end if;

  update public.deal_import_rows
  set deal_id = null
  where batch_id = p_batch_id
    and deal_id is not null;

  update public.deal_import_batches
  set status = 'unwound',
      unwound_at = now()
  where id = p_batch_id;

  return jsonb_build_object(
    'batch_id', p_batch_id,
    'deleted', v_deleted
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.user_store_access_same_group()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (
    select 1
    from public.profiles p
    join public.stores s on s.id = new.store_id
    where (p.id = new.user_id or p.user_id = new.user_id)
      and p.dealer_group_id = s.dealer_group_id
  ) then
    raise exception 'Store access must be within the user''s own dealer group' using errcode = '23514';
  end if;
  return new;
end;
$function$
;

-- =============================================================================
-- 7. Triggers
-- =============================================================================

CREATE TRIGGER deal_salespeople_require_same_store BEFORE INSERT OR UPDATE ON public.deal_salespeople FOR EACH ROW EXECUTE FUNCTION deal_salespeople_require_same_store();
CREATE TRIGGER deals_inventory_pricing BEFORE INSERT OR UPDATE ON public.deals FOR EACH ROW EXECUTE FUNCTION deals_inventory_pricing();
CREATE TRIGGER deals_log_created AFTER INSERT ON public.deals FOR EACH ROW EXECUTE FUNCTION log_deal_created();
CREATE TRIGGER deals_log_status_change AFTER UPDATE OF status ON public.deals FOR EACH ROW EXECUTE FUNCTION log_deal_status_changed();
CREATE TRIGGER deals_require_active_department BEFORE INSERT OR UPDATE OF department_id ON public.deals FOR EACH ROW EXECUTE FUNCTION deals_require_active_department();
CREATE TRIGGER deals_require_same_store_refs BEFORE INSERT OR UPDATE OF store_id, department_id, finance_manager_id ON public.deals FOR EACH ROW EXECUTE FUNCTION deals_require_same_store_refs();
CREATE TRIGGER deals_set_entered_by BEFORE INSERT ON public.deals FOR EACH ROW EXECUTE FUNCTION deals_set_entered_by();
CREATE TRIGGER departments_guard_delete BEFORE DELETE ON public.departments FOR EACH ROW EXECUTE FUNCTION departments_guard_delete();
CREATE TRIGGER departments_guard_update BEFORE INSERT OR UPDATE ON public.departments FOR EACH ROW EXECUTE FUNCTION departments_guard_update();
CREATE TRIGGER departments_validate_rollup BEFORE INSERT OR UPDATE OF store_id, rolls_up_to_department_id ON public.departments FOR EACH ROW EXECUTE FUNCTION departments_validate_rollup();
CREATE TRIGGER profiles_protect_privileged_columns BEFORE INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION profiles_protect_privileged_columns();
CREATE TRIGGER user_store_access_same_group BEFORE INSERT OR UPDATE ON public.user_store_access FOR EACH ROW EXECUTE FUNCTION user_store_access_same_group();

-- Safety net: any table created later in "public" gets row-level security turned on
-- automatically. (Newer Supabase projects may already have this, hence the DROP.)
DROP EVENT TRIGGER IF EXISTS ensure_rls;
CREATE EVENT TRIGGER ensure_rls ON ddl_command_end
  WHEN TAG IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  EXECUTE FUNCTION public.rls_auto_enable();

-- =============================================================================
-- 8. Row-level security: on for every table
-- =============================================================================

ALTER TABLE public.acq_buyers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acq_purchase_reported ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acq_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acq_stage_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acquisition_source_departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acquisition_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deal_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deal_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deal_import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deal_import_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deal_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deal_salespeople ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dealer_group_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dealer_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.department_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.department_makes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_managers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inv_acq_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inv_daily_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inv_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inv_price_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inv_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inv_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inv_write_down_bb_manual ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inv_write_down_cohort ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_bands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profit_center_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salespeople ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_calendar_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_store_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_makes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_models ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- 9. Row-level security policies (who can see / change which rows)
-- =============================================================================

CREATE POLICY acq_buyers_group_admin_write ON public.acq_buyers AS PERMISSIVE FOR ALL TO public
  USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE (((p.user_id = ( SELECT auth.uid() AS uid)) OR (p.id = ( SELECT auth.uid() AS uid))) AND (p.status = 'active'::user_status) AND (p.role = 'group_admin'::app_role) AND (p.dealer_group_id = acq_buyers.dealer_group_id)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE (((p.user_id = ( SELECT auth.uid() AS uid)) OR (p.id = ( SELECT auth.uid() AS uid))) AND (p.status = 'active'::user_status) AND (p.role = 'group_admin'::app_role) AND (p.dealer_group_id = acq_buyers.dealer_group_id)))));

CREATE POLICY acq_buyers_platform_write ON public.acq_buyers AS PERMISSIVE FOR ALL TO public
  USING (is_platform_admin())
  WITH CHECK (is_platform_admin());

CREATE POLICY acq_buyers_select ON public.acq_buyers AS PERMISSIVE FOR SELECT TO public
  USING ((is_platform_admin() OR (EXISTS ( SELECT 1
   FROM profiles p
  WHERE (((p.user_id = auth.uid()) OR (p.id = auth.uid())) AND (p.status = 'active'::user_status) AND (p.dealer_group_id = acq_buyers.dealer_group_id))))));

CREATE POLICY acq_purchase_reported_platform_all ON public.acq_purchase_reported AS PERMISSIVE FOR ALL TO public
  USING (is_platform_admin())
  WITH CHECK (is_platform_admin());

CREATE POLICY acq_purchases_platform_write ON public.acq_purchases AS PERMISSIVE FOR ALL TO public
  USING (is_platform_admin())
  WITH CHECK (is_platform_admin());

CREATE POLICY acq_purchases_select ON public.acq_purchases AS PERMISSIVE FOR SELECT TO public
  USING ((store_id IN ( SELECT accessible_store_ids() AS accessible_store_ids)));

CREATE POLICY acq_stage_events_platform_write ON public.acq_stage_events AS PERMISSIVE FOR ALL TO public
  USING (is_platform_admin())
  WITH CHECK (is_platform_admin());

CREATE POLICY acq_stage_events_select ON public.acq_stage_events AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM acq_purchases p
  WHERE ((p.id = acq_stage_events.purchase_id) AND (p.store_id IN ( SELECT accessible_store_ids() AS accessible_store_ids))))));

CREATE POLICY acquisition_source_departments_delete ON public.acquisition_source_departments AS PERMISSIVE FOR DELETE TO public
  USING ((EXISTS ( SELECT 1
   FROM (acquisition_sources a
     JOIN departments d ON ((d.id = acquisition_source_departments.department_id)))
  WHERE ((a.id = acquisition_source_departments.acquisition_source_id) AND (a.store_id = d.store_id) AND can_mutate_store(d.store_id)))));

CREATE POLICY acquisition_source_departments_insert ON public.acquisition_source_departments AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((EXISTS ( SELECT 1
   FROM (acquisition_sources a
     JOIN departments d ON ((d.id = acquisition_source_departments.department_id)))
  WHERE ((a.id = acquisition_source_departments.acquisition_source_id) AND (a.store_id = d.store_id) AND can_mutate_store(d.store_id)))));

CREATE POLICY acquisition_source_departments_select ON public.acquisition_source_departments AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM departments d
  WHERE ((d.id = acquisition_source_departments.department_id) AND (d.store_id IN ( SELECT accessible_store_ids() AS accessible_store_ids))))));

CREATE POLICY acquisition_sources_group_members_select ON public.acquisition_sources AS PERMISSIVE FOR SELECT TO public
  USING ((store_id IN ( SELECT accessible_store_ids() AS accessible_store_ids)));

CREATE POLICY acquisition_sources_members_insert ON public.acquisition_sources AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (can_mutate_store(store_id));

CREATE POLICY acquisition_sources_members_update ON public.acquisition_sources AS PERMISSIVE FOR UPDATE TO public
  USING (can_mutate_store(store_id))
  WITH CHECK (can_mutate_store(store_id));

CREATE POLICY deal_events_select_store_access ON public.deal_events AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM deals d
  WHERE ((d.id = deal_events.deal_id) AND (d.store_id IN ( SELECT accessible_store_ids() AS accessible_store_ids))))));

CREATE POLICY p_deal_flags_delete ON public.deal_flags AS PERMISSIVE FOR DELETE TO public
  USING ((EXISTS ( SELECT 1
   FROM deals d
  WHERE ((d.id = deal_flags.deal_id) AND can_mutate_store(d.store_id)))));

CREATE POLICY p_deal_flags_read ON public.deal_flags AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM deals d
  WHERE ((d.id = deal_flags.deal_id) AND (d.store_id IN ( SELECT accessible_store_ids() AS accessible_store_ids))))));

CREATE POLICY p_deal_flags_update ON public.deal_flags AS PERMISSIVE FOR UPDATE TO public
  USING ((EXISTS ( SELECT 1
   FROM deals d
  WHERE ((d.id = deal_flags.deal_id) AND can_mutate_store(d.store_id)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM deals d
  WHERE ((d.id = deal_flags.deal_id) AND can_mutate_store(d.store_id)))));

CREATE POLICY p_deal_flags_write ON public.deal_flags AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((EXISTS ( SELECT 1
   FROM deals d
  WHERE ((d.id = deal_flags.deal_id) AND can_mutate_store(d.store_id)))));

CREATE POLICY deal_import_batches_platform_admin_all ON public.deal_import_batches AS PERMISSIVE FOR ALL TO public
  USING (is_platform_admin())
  WITH CHECK (is_platform_admin());

CREATE POLICY deal_import_rows_platform_admin_all ON public.deal_import_rows AS PERMISSIVE FOR ALL TO public
  USING (is_platform_admin())
  WITH CHECK (is_platform_admin());

CREATE POLICY deal_notes_group_members_insert ON public.deal_notes AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((EXISTS ( SELECT 1
   FROM deals d
  WHERE ((deal_notes.deal_id = d.id) AND can_mutate_store(d.store_id)))));

CREATE POLICY deal_notes_group_members_select ON public.deal_notes AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM deals d
  WHERE ((d.id = deal_notes.deal_id) AND (d.store_id IN ( SELECT accessible_store_ids() AS accessible_store_ids))))));

CREATE POLICY deal_salespeople_group_members_delete ON public.deal_salespeople AS PERMISSIVE FOR DELETE TO public
  USING ((EXISTS ( SELECT 1
   FROM deals d
  WHERE ((deal_salespeople.deal_id = d.id) AND can_mutate_store(d.store_id)))));

CREATE POLICY deal_salespeople_group_members_insert ON public.deal_salespeople AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((EXISTS ( SELECT 1
   FROM deals d
  WHERE ((deal_salespeople.deal_id = d.id) AND can_mutate_store(d.store_id)))));

CREATE POLICY deal_salespeople_group_members_select ON public.deal_salespeople AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM deals d
  WHERE ((d.id = deal_salespeople.deal_id) AND (d.store_id IN ( SELECT accessible_store_ids() AS accessible_store_ids))))));

CREATE POLICY deal_salespeople_group_members_update ON public.deal_salespeople AS PERMISSIVE FOR UPDATE TO public
  USING ((EXISTS ( SELECT 1
   FROM deals d
  WHERE ((deal_salespeople.deal_id = d.id) AND can_mutate_store(d.store_id)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM deals d
  WHERE ((deal_salespeople.deal_id = d.id) AND can_mutate_store(d.store_id)))));

CREATE POLICY deal_salespeople_platform_admin_select ON public.deal_salespeople AS PERMISSIVE FOR SELECT TO public
  USING (( SELECT is_platform_admin() AS is_platform_admin));

CREATE POLICY dealer_groups_group_admins_select ON public.dealer_groups AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.dealer_group_id = dealer_groups.id) AND ((p.user_id = ( SELECT auth.uid() AS uid)) OR (p.id = ( SELECT auth.uid() AS uid))) AND (p.status = 'active'::user_status) AND (p.role = 'group_admin'::app_role)))));

CREATE POLICY dealer_groups_platform_admin_all ON public.dealer_groups AS PERMISSIVE FOR ALL TO public
  USING (is_platform_admin())
  WITH CHECK (is_platform_admin());

CREATE POLICY deals_group_members_insert ON public.deals AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (can_mutate_store(store_id));

CREATE POLICY deals_group_members_select ON public.deals AS PERMISSIVE FOR SELECT TO public
  USING ((store_id IN ( SELECT accessible_store_ids() AS accessible_store_ids)));

CREATE POLICY deals_group_members_update ON public.deals AS PERMISSIVE FOR UPDATE TO public
  USING (can_mutate_store(store_id))
  WITH CHECK (can_mutate_store(store_id));

CREATE POLICY deals_platform_admin_select ON public.deals AS PERMISSIVE FOR SELECT TO public
  USING (( SELECT is_platform_admin() AS is_platform_admin));

CREATE POLICY department_goals_members_insert ON public.department_goals AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((EXISTS ( SELECT 1
   FROM departments d
  WHERE ((d.id = department_goals.department_id) AND can_mutate_store(d.store_id)))));

CREATE POLICY department_goals_members_select ON public.department_goals AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM departments d
  WHERE ((d.id = department_goals.department_id) AND (d.store_id IN ( SELECT accessible_store_ids() AS accessible_store_ids))))));

CREATE POLICY department_goals_members_update ON public.department_goals AS PERMISSIVE FOR UPDATE TO public
  USING ((EXISTS ( SELECT 1
   FROM departments d
  WHERE ((d.id = department_goals.department_id) AND can_mutate_store(d.store_id)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM departments d
  WHERE ((d.id = department_goals.department_id) AND can_mutate_store(d.store_id)))));

CREATE POLICY department_goals_platform_admin_all ON public.department_goals AS PERMISSIVE FOR ALL TO public
  USING (is_platform_admin())
  WITH CHECK (is_platform_admin());

CREATE POLICY department_makes_delete ON public.department_makes AS PERMISSIVE FOR DELETE TO public
  USING ((EXISTS ( SELECT 1
   FROM departments d
  WHERE ((d.id = department_makes.department_id) AND can_mutate_store(d.store_id)))));

CREATE POLICY department_makes_insert ON public.department_makes AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((EXISTS ( SELECT 1
   FROM departments d
  WHERE ((d.id = department_makes.department_id) AND can_mutate_store(d.store_id)))));

CREATE POLICY department_makes_select ON public.department_makes AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM departments d
  WHERE ((d.id = department_makes.department_id) AND (d.store_id IN ( SELECT accessible_store_ids() AS accessible_store_ids))))));

CREATE POLICY departments_group_members_select ON public.departments AS PERMISSIVE FOR SELECT TO public
  USING ((store_id IN ( SELECT accessible_store_ids() AS accessible_store_ids)));

CREATE POLICY departments_platform_admin_insert ON public.departments AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (( SELECT is_platform_admin() AS is_platform_admin));

CREATE POLICY departments_platform_admin_update ON public.departments AS PERMISSIVE FOR UPDATE TO authenticated
  USING (( SELECT is_platform_admin() AS is_platform_admin))
  WITH CHECK (( SELECT is_platform_admin() AS is_platform_admin));

CREATE POLICY finance_managers_members_insert ON public.finance_managers AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (can_mutate_store(store_id));

CREATE POLICY finance_managers_members_select ON public.finance_managers AS PERMISSIVE FOR SELECT TO public
  USING ((store_id IN ( SELECT accessible_store_ids() AS accessible_store_ids)));

CREATE POLICY finance_managers_members_update ON public.finance_managers AS PERMISSIVE FOR UPDATE TO public
  USING (can_mutate_store(store_id))
  WITH CHECK (can_mutate_store(store_id));

CREATE POLICY finance_managers_platform_admin_all ON public.finance_managers AS PERMISSIVE FOR ALL TO public
  USING (is_platform_admin())
  WITH CHECK (is_platform_admin());

CREATE POLICY inv_acq_tags_platform_write ON public.inv_acq_tags AS PERMISSIVE FOR ALL TO public
  USING (is_platform_admin())
  WITH CHECK (is_platform_admin());

CREATE POLICY inv_acq_tags_select ON public.inv_acq_tags AS PERMISSIVE FOR SELECT TO public
  USING (has_store_access(store_id));

CREATE POLICY inv_daily_metrics_platform_write ON public.inv_daily_metrics AS PERMISSIVE FOR ALL TO public
  USING (is_platform_admin())
  WITH CHECK (is_platform_admin());

CREATE POLICY inv_daily_metrics_select ON public.inv_daily_metrics AS PERMISSIVE FOR SELECT TO public
  USING ((store_id IN ( SELECT accessible_store_ids() AS accessible_store_ids)));

CREATE POLICY inv_movements_platform_write ON public.inv_movements AS PERMISSIVE FOR ALL TO public
  USING (is_platform_admin())
  WITH CHECK (is_platform_admin());

CREATE POLICY inv_movements_select ON public.inv_movements AS PERMISSIVE FOR SELECT TO public
  USING ((store_id IN ( SELECT accessible_store_ids() AS accessible_store_ids)));

CREATE POLICY inv_price_actions_platform_write ON public.inv_price_actions AS PERMISSIVE FOR ALL TO public
  USING (is_platform_admin())
  WITH CHECK (is_platform_admin());

CREATE POLICY inv_price_actions_select ON public.inv_price_actions AS PERMISSIVE FOR SELECT TO public
  USING ((store_id IN ( SELECT accessible_store_ids() AS accessible_store_ids)));

CREATE POLICY inv_snapshots_platform_write ON public.inv_snapshots AS PERMISSIVE FOR ALL TO public
  USING (is_platform_admin())
  WITH CHECK (is_platform_admin());

CREATE POLICY inv_snapshots_select ON public.inv_snapshots AS PERMISSIVE FOR SELECT TO public
  USING ((store_id IN ( SELECT accessible_store_ids() AS accessible_store_ids)));

CREATE POLICY inv_units_platform_write ON public.inv_units AS PERMISSIVE FOR ALL TO public
  USING (is_platform_admin())
  WITH CHECK (is_platform_admin());

CREATE POLICY inv_units_select ON public.inv_units AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM inv_snapshots s
  WHERE ((s.id = inv_units.snapshot_id) AND (s.store_id IN ( SELECT accessible_store_ids() AS accessible_store_ids))))));

CREATE POLICY inv_write_down_bb_manual_select ON public.inv_write_down_bb_manual AS PERMISSIVE FOR SELECT TO public
  USING (has_store_access(store_id));

CREATE POLICY inv_write_down_bb_manual_write ON public.inv_write_down_bb_manual AS PERMISSIVE FOR ALL TO public
  USING (can_mutate_store(store_id))
  WITH CHECK (can_mutate_store(store_id));

CREATE POLICY inv_write_down_cohort_platform_write ON public.inv_write_down_cohort AS PERMISSIVE FOR ALL TO public
  USING (is_platform_admin())
  WITH CHECK (is_platform_admin());

CREATE POLICY inv_write_down_cohort_select ON public.inv_write_down_cohort AS PERMISSIVE FOR SELECT TO public
  USING (has_store_access(store_id));

CREATE POLICY p_profiles_self ON public.profiles AS PERMISSIVE FOR SELECT TO public
  USING ((id = auth.uid()));

CREATE POLICY profiles_select_own_or_admin ON public.profiles AS PERMISSIVE FOR SELECT TO public
  USING ((is_platform_admin() OR (user_id = auth.uid()) OR (id = auth.uid())));

CREATE POLICY profiles_update_self ON public.profiles AS PERMISSIVE FOR UPDATE TO public
  USING (((user_id = auth.uid()) OR (id = auth.uid())))
  WITH CHECK (((user_id = auth.uid()) OR (id = auth.uid())));

CREATE POLICY profit_center_settings_group_members_select ON public.profit_center_settings AS PERMISSIVE FOR SELECT TO public
  USING (((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.dealer_group_id = profit_center_settings.dealer_group_id) AND (p.user_id = auth.uid()) AND (p.status = 'active'::user_status)))) OR is_platform_admin()));

CREATE POLICY profit_center_settings_platform_admin_all ON public.profit_center_settings AS PERMISSIVE FOR ALL TO public
  USING (is_platform_admin())
  WITH CHECK (is_platform_admin());

CREATE POLICY salespeople_group_members_select ON public.salespeople AS PERMISSIVE FOR SELECT TO public
  USING ((store_id IN ( SELECT accessible_store_ids() AS accessible_store_ids)));

CREATE POLICY salespeople_members_insert ON public.salespeople AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (can_mutate_store(store_id));

CREATE POLICY salespeople_members_update ON public.salespeople AS PERMISSIVE FOR UPDATE TO public
  USING (can_mutate_store(store_id))
  WITH CHECK (can_mutate_store(store_id));

CREATE POLICY store_calendar_group_members_select ON public.store_calendar_days AS PERMISSIVE FOR SELECT TO public
  USING ((store_id IN ( SELECT accessible_store_ids() AS accessible_store_ids)));

CREATE POLICY store_calendar_members_insert ON public.store_calendar_days AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (can_mutate_store(store_id));

CREATE POLICY store_calendar_members_update ON public.store_calendar_days AS PERMISSIVE FOR UPDATE TO public
  USING (can_mutate_store(store_id))
  WITH CHECK (can_mutate_store(store_id));

CREATE POLICY stores_group_members_select ON public.stores AS PERMISSIVE FOR SELECT TO public
  USING ((id IN ( SELECT accessible_store_ids() AS accessible_store_ids)));

CREATE POLICY stores_platform_admin_select ON public.stores AS PERMISSIVE FOR SELECT TO public
  USING (( SELECT is_platform_admin() AS is_platform_admin));

CREATE POLICY trades_group_members_delete ON public.trades AS PERMISSIVE FOR DELETE TO public
  USING ((EXISTS ( SELECT 1
   FROM deals d
  WHERE ((trades.deal_id = d.id) AND can_mutate_store(d.store_id)))));

CREATE POLICY trades_group_members_insert ON public.trades AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((EXISTS ( SELECT 1
   FROM deals d
  WHERE ((trades.deal_id = d.id) AND can_mutate_store(d.store_id)))));

CREATE POLICY trades_group_members_select ON public.trades AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM deals d
  WHERE ((d.id = trades.deal_id) AND (d.store_id IN ( SELECT accessible_store_ids() AS accessible_store_ids))))));

CREATE POLICY trades_group_members_update ON public.trades AS PERMISSIVE FOR UPDATE TO public
  USING ((EXISTS ( SELECT 1
   FROM deals d
  WHERE ((trades.deal_id = d.id) AND can_mutate_store(d.store_id)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM deals d
  WHERE ((trades.deal_id = d.id) AND can_mutate_store(d.store_id)))));

CREATE POLICY trades_platform_admin_select ON public.trades AS PERMISSIVE FOR SELECT TO public
  USING (( SELECT is_platform_admin() AS is_platform_admin));

CREATE POLICY user_store_access_platform_admin_all ON public.user_store_access AS PERMISSIVE FOR ALL TO public
  USING (is_platform_admin())
  WITH CHECK (is_platform_admin());

CREATE POLICY user_store_access_select_own ON public.user_store_access AS PERMISSIVE FOR SELECT TO public
  USING (((user_id = auth.uid()) OR (user_id = current_profile_id())));

CREATE POLICY vehicle_makes_insert ON public.vehicle_makes AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (is_platform_admin());

CREATE POLICY vehicle_makes_select ON public.vehicle_makes AS PERMISSIVE FOR SELECT TO authenticated
  USING (true);

CREATE POLICY vehicle_makes_update ON public.vehicle_makes AS PERMISSIVE FOR UPDATE TO authenticated
  USING (is_platform_admin())
  WITH CHECK (is_platform_admin());

CREATE POLICY vehicle_models_insert ON public.vehicle_models AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (is_platform_admin());

CREATE POLICY vehicle_models_select ON public.vehicle_models AS PERMISSIVE FOR SELECT TO authenticated
  USING (true);

CREATE POLICY vehicle_models_update ON public.vehicle_models AS PERMISSIVE FOR UPDATE TO authenticated
  USING (is_platform_admin())
  WITH CHECK (is_platform_admin());

-- =============================================================================
-- 10. Privileges. Start from nothing, then grant exactly what production has.
--     (Row-level security above still decides which ROWS each user sees.)
--     NOTE: "authenticated" holds TRUNCATE/TRIGGER/REFERENCES/MAINTAIN on most
--     tables. The app never uses them; tightening this is a ROADMAP item, done in
--     its own migration so this file stays an exact mirror of production.
-- =============================================================================

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated, service_role;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.acq_buyers TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.acq_buyers TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.acq_purchase_reported TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.acq_purchase_reported TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.acq_purchases TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.acq_purchases TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.acq_stage_events TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.acq_stage_events TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.acquisition_source_departments TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.acquisition_source_departments TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.acquisition_sources TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.acquisition_sources TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.audit_logs TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.audit_logs TO service_role;
GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER ON TABLE public.deal_events TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.deal_events TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.deal_flags TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.deal_flags TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.deal_import_batches TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.deal_import_batches TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.deal_import_rows TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.deal_import_rows TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.deal_notes TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.deal_notes TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.deal_salespeople TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.deal_salespeople TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.dealer_group_requests TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.dealer_group_requests TO service_role;
GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER ON TABLE public.dealer_groups TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.dealer_groups TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.deals TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.deals TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.department_goals TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.department_goals TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.department_makes TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.department_makes TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.departments TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.departments TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.finance_managers TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.finance_managers TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.inv_acq_tags TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.inv_acq_tags TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.inv_daily_metrics TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.inv_daily_metrics TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.inv_movements TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.inv_movements TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.inv_price_actions TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.inv_price_actions TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.inv_snapshots TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.inv_snapshots TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.inv_units TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.inv_units TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.inv_write_down_bb_manual TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.inv_write_down_bb_manual TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.inv_write_down_cohort TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.inv_write_down_cohort TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.price_bands TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.price_bands TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.profiles TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.profiles TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.profit_center_settings TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.profit_center_settings TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.salespeople TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.salespeople TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.store_calendar_days TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.store_calendar_days TO service_role;
GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER ON TABLE public.stores TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.stores TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.trades TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.trades TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.user_store_access TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.user_store_access TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.vehicle_makes TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.vehicle_makes TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.vehicle_models TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.vehicle_models TO service_role;

GRANT EXECUTE ON FUNCTION public.accessible_store_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.accessible_store_ids() TO service_role;
GRANT EXECUTE ON FUNCTION public.can_mutate_store(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_mutate_store(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.commit_deal_import_batch(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.current_profile_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_profile_id() TO service_role;
GRANT EXECUTE ON FUNCTION public.deal_salespeople_require_same_store() TO service_role;
GRANT EXECUTE ON FUNCTION public.deals_inventory_pricing() TO service_role;
GRANT EXECUTE ON FUNCTION public.deals_require_active_department() TO service_role;
GRANT EXECUTE ON FUNCTION public.deals_require_same_store_refs() TO service_role;
GRANT EXECUTE ON FUNCTION public.deals_set_entered_by() TO service_role;
GRANT EXECUTE ON FUNCTION public.departments_guard_delete() TO service_role;
GRANT EXECUTE ON FUNCTION public.departments_guard_update() TO service_role;
GRANT EXECUTE ON FUNCTION public.departments_validate_rollup() TO authenticated;
GRANT EXECUTE ON FUNCTION public.departments_validate_rollup() TO service_role;
GRANT EXECUTE ON FUNCTION public.ensure_vehicle_model(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_vehicle_model(uuid,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.has_store_access(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_store_access(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.is_owner_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_owner_admin() TO service_role;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO service_role;
GRANT EXECUTE ON FUNCTION public.is_preowned_department(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_preowned_department(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.list_price_enforced_from() TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_price_enforced_from() TO service_role;
GRANT EXECUTE ON FUNCTION public.log_deal_created() TO service_role;
GRANT EXECUTE ON FUNCTION public.log_deal_status_changed() TO service_role;
GRANT EXECUTE ON FUNCTION public.profiles_protect_privileged_columns() TO service_role;
GRANT EXECUTE ON FUNCTION public.profit_center_deal_bundle(uuid[],date,date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.profit_center_deal_bundle(uuid[],date,date) TO service_role;
GRANT EXECUTE ON FUNCTION public.resolve_inventory_pricing(uuid,text,date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_inventory_pricing(uuid,text,date) TO service_role;
GRANT EXECUTE ON FUNCTION public.rls_auto_enable() TO service_role;
GRANT EXECUTE ON FUNCTION public.store_has_inventory_coverage(uuid,date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.store_has_inventory_coverage(uuid,date) TO service_role;
GRANT EXECUTE ON FUNCTION public.sync_dealer_group_plan_cache(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.unwind_deal_import_batch(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.user_store_access_same_group() TO service_role;

-- Defaults for objects the postgres role creates in "public" later. No access for
-- anon; new tables get no row access for signed-in users until a migration grants it.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO authenticated, service_role;

-- =============================================================================
-- 11. Descriptions
-- =============================================================================

COMMENT ON TYPE public.acq_purchase_stage IS 'Acquire purchase pipeline stages; seller_unwind is an exit with no required card fields';

COMMENT ON TABLE public.acq_purchase_reported IS 'Payable commission inputs. Platform admin and owner admin only.';
COMMENT ON COLUMN public.acq_purchase_reported.pack_amount IS 'Pack added into payable gross.';
COMMENT ON COLUMN public.acq_purchase_reported.buy_fee IS 'Buy fee added into payable gross.';
COMMENT ON COLUMN public.acq_purchases.store_id IS 'Destination dealership; nullable when store is TBD at purchase time';
COMMENT ON COLUMN public.acq_purchases.exit_strategy IS 'When stage=sold: retail vs wholesale_sold. Wholesale stage itself is the active wholesale queue.';
COMMENT ON COLUMN public.acq_purchases.body_style IS 'Same option set as deals.body_style (lib/vehicle BODY_STYLES)';
COMMENT ON COLUMN public.acq_purchases.drivetrain IS 'Same option set as deals.drivetrain (lib/vehicle DRIVETRAINS)';
COMMENT ON COLUMN public.acq_purchases.on_hold IS 'True when office/title (or similar) blocks sale; orthogonal to stage.';
COMMENT ON COLUMN public.acq_purchases.transport_scheduled IS 'True once transport has been scheduled with broker/carrier; orthogonal to stage.';
COMMENT ON COLUMN public.acq_purchases.retail_store_id IS 'Other store in the auto group that retailed an internal transfer. Next store gross is credited there.';
COMMENT ON COLUMN public.acq_purchases.retail_sold_date IS 'Date the retail store sold an internal transfer. Next store gross is credited in this month.';
COMMENT ON COLUMN public.acq_purchases.live_dsr IS 'Days since last website price change, synced from Inventory Command inv_units.dsr.';
COMMENT ON COLUMN public.dealer_group_requests.request_mode IS 'new = create dealership/group; existing = join an existing dealership/group';
COMMENT ON COLUMN public.dealer_groups.acquire_enabled IS 'Addon flag: unlocks Acquire (Purchases + Performance) for the dealer group.';
COMMENT ON COLUMN public.deals.customer_last_name IS 'Customer last name. Nullable for pending deals with incomplete identity.';
COMMENT ON COLUMN public.deals.list_price IS 'Asking/list price at sale. Null when list_price_na is true.';
COMMENT ON COLUMN public.deals.list_price_na IS 'When true, list price was unavailable; exclude deal from lost-gross averages.';
COMMENT ON COLUMN public.deals.trade_status IS 'Whether the deal includes a trade-in (has_trade) or not (no_trade).';
COMMENT ON COLUMN public.deals.msrp IS 'Manufacturer suggested retail price. Typically set for new vehicles; null when unknown or not applicable.';
COMMENT ON COLUMN public.deals.sale_mmr IS 'MMR locked at close for pre-owned deals (last reported while on lot, or manual).';
COMMENT ON COLUMN public.deals.sale_jd IS 'JD Power Clean Trade locked at close for pre-owned deals (last reported while on lot, or manual).';
COMMENT ON COLUMN public.deals.sale_books_at IS 'Timestamp/date of the book values used (inventory snapshot date or manual save time).';
COMMENT ON COLUMN public.deals.sale_books_source IS 'inventory_snapshot | acquire_frozen | manual';
COMMENT ON COLUMN public.deals.sale_books_manual IS 'When true, close/backfill must not overwrite sale_mmr / sale_jd.';
COMMENT ON COLUMN public.deals.sale_pom IS 'Adjusted % of market (POM) locked at close for pre-owned deals from last inventory report.';
COMMENT ON COLUMN public.deals.list_price_source IS 'inventory_snapshot | manual | missing | legacy — where list_price came from.';
COMMENT ON COLUMN public.deals.list_price_at IS 'Inventory snapshot date the list price was taken from.';
COMMENT ON COLUMN public.deals.sale_inv_disp IS 'Planned disposition (retail/subprime/wholesale) from the last inventory upload at sale.';
COMMENT ON COLUMN public.deals.list_price_entered IS 'List price originally typed by the user before inventory locking (audit only).';
COMMENT ON COLUMN public.departments.rolls_up_to_department_id IS 'Optional parent department for dashboard/calendar/goal rollup. Child deals stay on this department; volume rolls into the parent card and combined goal.';
COMMENT ON TABLE public.inv_acq_tags IS 'Manual acquisition source per store + stock #. Overrides the stock-number rule forever until changed.';
COMMENT ON COLUMN public.inv_units.ctm_pct IS 'vAuto Adj Cost to Market, as a percent (85 = 85%).';
COMMENT ON COLUMN public.inv_units.site_srp IS 'Dealer website (eProcess) SRP; srp/vdp stay AutoTrader + Cars.com.';
COMMENT ON COLUMN public.inv_units.market_price IS 'Derived: price / (pom / 100).';
COMMENT ON COLUMN public.inv_units.raw IS 'Full export row keyed by header text.';
COMMENT ON COLUMN public.inv_units.bb_avg_wholesale IS 'Black Book Average Wholesale from the daily inventory upload.';
COMMENT ON TABLE public.inv_write_down_bb_manual IS 'Manual Black Book Average Wholesale for write-down units missing a book value. Stays flagged with entered_on.';
COMMENT ON TABLE public.inv_write_down_cohort IS 'Year-end write-down watch list. Units that will be 60+ days old on Dec 31; sold when they leave inventory.';
COMMENT ON COLUMN public.inv_write_down_cohort.disp IS 'Inventory disposition at last sync: retail (prime), subprime, or wholesale.';
COMMENT ON COLUMN public.trades.vin IS 'Trade-in VIN. Optional for pending; required before close.';

COMMENT ON FUNCTION public.accessible_store_ids() IS 'Stores the caller may access. Platform staff (aal2): all. Others: active profile + group_admin of the group or explicit user_store_access, and only while the store and its group are not canceled/deactivated.';
COMMENT ON FUNCTION public.is_owner_admin() IS 'True for active owner_admin whose session has completed TOTP (aal2).';
COMMENT ON FUNCTION public.is_platform_admin() IS 'True for active platform staff (platform_admin or owner_admin) on an MFA (aal2) session.';
COMMENT ON FUNCTION public.profiles_protect_privileged_columns() IS 'Profiles: inserts only by server/DB; owner_admin rows locked from the API; platform_admin rows changeable only by owner_admin (aal2); other privileged columns only by platform staff (aal2).';
