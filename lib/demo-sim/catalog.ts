/**
 * The vehicles the demo stores sell. Where a used car came from sets what it typically makes and how
 * fast it sells (SOURCE_PROFILES, Dylan's numbers from real stores, 12/15). Within a source, the kind
 * of model moves it up or down: stars turn fast and gross well; dogs sit and make little.
 */
import type { UsedSource } from "./stores";

export type ModelGroup = "star" | "solid" | "weak" | "dog";

export type SourceProfile = {
  /** Typical front gross, back gross and days to sell (counted from the day the car was bought). */
  front: number;
  back: number;
  turn: number;
  /** Share of this source's sales that bring in a trade. */
  tradeRate: number;
};

/** Ranked by gross: new car trades, DealerACQ, used car trades, auction. */
export const SOURCE_PROFILES: Record<UsedSource, SourceProfile> = {
  "New Car Trade": { front: 2000, back: 1700, turn: 40, tradeRate: 0.35 },
  // Trade rate lowered 12/18 (Dylan) from 0.45 to match Jim Butler: ~30% of DealerACQ cars bring a
  // trade (24-36% by period), about the same as their other used cars. Also the Profit Simulator's start.
  "DealerACQ Purchase": { front: 1450, back: 2050, turn: 44, tradeRate: 0.27 },
  "Used Car Trade": { front: 1300, back: 1350, turn: 36, tradeRate: 0.3 },
  Auction: { front: 800, back: 1600, turn: 48, tradeRate: 0.33 },
  "Street Purchase": { front: 1600, back: 1500, turn: 40, tradeRate: 0.32 },
  "Lease Return": { front: 1500, back: 1700, turn: 38, tradeRate: 0.35 },
  "Internal Transfer": { front: 900, back: 1600, turn: 45, tradeRate: 0.32 },
};

export type GroupAdjust = {
  /** Multiplies the source's days to sell. */
  turn: number;
  /** Added to the source's front and back gross, and to its trade rate. */
  front: number;
  back: number;
  trade: number;
  /** Longest typical days on the lot (opening inventory ages). */
  maxAge: number;
};

export const GROUPS: Record<ModelGroup, GroupAdjust> = {
  star: { turn: 0.7, front: 450, back: 200, trade: 0.07, maxAge: 30 },
  solid: { turn: 0.95, front: 100, back: 50, trade: 0.02, maxAge: 50 },
  weak: { turn: 1.25, front: -250, back: -150, trade: -0.04, maxAge: 75 },
  dog: { turn: 1.6, front: -700, back: -350, trade: -0.09, maxAge: 100 },
};

/** Which groups the stores bought before and after hiring DealerACQ (Acquire). */
export const BUY_MIX_BEFORE: Record<ModelGroup, number> = { star: 0.12, solid: 0.34, weak: 0.27, dog: 0.27 };
export const BUY_MIX_AFTER: Record<ModelGroup, number> = { star: 0.34, solid: 0.46, weak: 0.15, dog: 0.05 };

export type UsedModel = {
  make: string;
  model: string;
  group: ModelGroup;
  /** Typical retail price of a 3-year-old example with average miles. */
  base: number;
  body: string;
  drive: string[];
  trims: string[];
};

export const USED_MODELS: UsedModel[] = [
  // Stars
  { make: "Toyota", model: "Tacoma", group: "star", base: 36500, body: "Pickup", drive: ["4WD", "RWD"], trims: ["SR5", "TRD Sport", "TRD Off-Road", "Limited"] },
  { make: "Toyota", model: "4Runner", group: "star", base: 39500, body: "SUV", drive: ["4WD"], trims: ["SR5", "TRD Off-Road", "Limited"] },
  { make: "Ford", model: "F-150", group: "star", base: 41000, body: "Pickup", drive: ["4WD"], trims: ["XLT", "Lariat", "STX", "King Ranch"] },
  { make: "Jeep", model: "Wrangler", group: "star", base: 35500, body: "SUV", drive: ["4WD"], trims: ["Sport", "Sahara", "Rubicon"] },
  { make: "Toyota", model: "RAV4", group: "star", base: 29500, body: "SUV", drive: ["AWD", "FWD"], trims: ["LE", "XLE", "XLE Premium", "Adventure"] },
  { make: "Hyundai", model: "Tucson", group: "star", base: 25500, body: "SUV", drive: ["AWD", "FWD"], trims: ["SE", "SEL", "N Line", "Limited"] },
  { make: "Ford", model: "Bronco Sport", group: "star", base: 28500, body: "SUV", drive: ["4WD"], trims: ["Big Bend", "Outer Banks", "Badlands"] },
  { make: "Honda", model: "CR-V", group: "star", base: 28500, body: "SUV", drive: ["AWD", "FWD"], trims: ["EX", "EX-L", "Sport"] },
  { make: "Toyota", model: "Tundra", group: "star", base: 45500, body: "Pickup", drive: ["4WD"], trims: ["SR5", "Limited", "Platinum"] },
  // Solid
  { make: "Toyota", model: "Camry", group: "solid", base: 25500, body: "Sedan", drive: ["FWD"], trims: ["LE", "SE", "XSE", "XLE"] },
  { make: "Ford", model: "Explorer", group: "solid", base: 32500, body: "SUV", drive: ["4WD", "RWD"], trims: ["XLT", "Limited", "ST"] },
  { make: "Hyundai", model: "Santa Fe", group: "solid", base: 27500, body: "SUV", drive: ["AWD", "FWD"], trims: ["SEL", "XRT", "Limited"] },
  { make: "Toyota", model: "Highlander", group: "solid", base: 36500, body: "SUV", drive: ["AWD", "FWD"], trims: ["LE", "XLE", "Limited"] },
  { make: "Ford", model: "Escape", group: "solid", base: 22500, body: "SUV", drive: ["AWD", "FWD"], trims: ["SE", "SEL", "Titanium"] },
  { make: "Honda", model: "Accord", group: "solid", base: 25500, body: "Sedan", drive: ["FWD"], trims: ["Sport", "EX-L", "Touring"] },
  { make: "Chevrolet", model: "Equinox", group: "solid", base: 22000, body: "SUV", drive: ["AWD", "FWD"], trims: ["LT", "RS", "Premier"] },
  { make: "Hyundai", model: "Palisade", group: "solid", base: 36000, body: "SUV", drive: ["AWD", "FWD"], trims: ["SEL", "XRT", "Limited", "Calligraphy"] },
  { make: "Toyota", model: "Corolla", group: "solid", base: 20500, body: "Sedan", drive: ["FWD"], trims: ["LE", "SE", "XSE"] },
  { make: "Ford", model: "Ranger", group: "solid", base: 31000, body: "Pickup", drive: ["4WD"], trims: ["XL", "XLT", "Lariat"] },
  { make: "Chevrolet", model: "Silverado 1500", group: "solid", base: 38500, body: "Pickup", drive: ["4WD"], trims: ["LT", "RST", "LTZ"] },
  { make: "Ram", model: "1500", group: "solid", base: 36500, body: "Pickup", drive: ["4WD"], trims: ["Big Horn", "Laramie", "Rebel"] },
  { make: "Kia", model: "Telluride", group: "solid", base: 38000, body: "SUV", drive: ["AWD"], trims: ["S", "EX", "SX"] },
  // Weak
  { make: "Hyundai", model: "Elantra", group: "weak", base: 17500, body: "Sedan", drive: ["FWD"], trims: ["SE", "SEL", "Limited"] },
  { make: "Ford", model: "Edge", group: "weak", base: 24000, body: "SUV", drive: ["AWD"], trims: ["SEL", "Titanium", "ST"] },
  { make: "Chevrolet", model: "Malibu", group: "weak", base: 18500, body: "Sedan", drive: ["FWD"], trims: ["LS", "LT", "RS"] },
  { make: "Hyundai", model: "Sonata", group: "weak", base: 20000, body: "Sedan", drive: ["FWD"], trims: ["SE", "SEL", "SEL Plus"] },
  { make: "Nissan", model: "Rogue", group: "weak", base: 21500, body: "SUV", drive: ["AWD", "FWD"], trims: ["S", "SV", "SL"] },
  { make: "Kia", model: "Forte", group: "weak", base: 16500, body: "Sedan", drive: ["FWD"], trims: ["LXS", "GT-Line"] },
  { make: "Ford", model: "Fusion", group: "weak", base: 15500, body: "Sedan", drive: ["FWD"], trims: ["SE", "Titanium"] },
  { make: "Chevrolet", model: "Traverse", group: "weak", base: 27000, body: "SUV", drive: ["AWD", "FWD"], trims: ["LT", "RS", "Premier"] },
  // Dogs
  { make: "Nissan", model: "Altima", group: "dog", base: 18000, body: "Sedan", drive: ["FWD"], trims: ["2.5 S", "2.5 SV", "2.5 SR"] },
  { make: "Chrysler", model: "300", group: "dog", base: 23000, body: "Sedan", drive: ["RWD", "AWD"], trims: ["Touring", "Touring L", "300S"] },
  { make: "Dodge", model: "Journey", group: "dog", base: 13500, body: "SUV", drive: ["FWD"], trims: ["SE", "Crossroad"] },
  { make: "BMW", model: "5 Series", group: "dog", base: 30500, body: "Sedan", drive: ["AWD"], trims: ["530i xDrive", "540i xDrive"] },
  { make: "Infiniti", model: "Q50", group: "dog", base: 24000, body: "Sedan", drive: ["AWD"], trims: ["Luxe", "Sport"] },
  { make: "Ford", model: "EcoSport", group: "dog", base: 15000, body: "SUV", drive: ["4WD", "FWD"], trims: ["SE", "Titanium"] },
  { make: "Dodge", model: "Charger", group: "dog", base: 25000, body: "Sedan", drive: ["RWD"], trims: ["SXT", "GT", "R/T"] },
];

export type NewModel = { model: string; msrp: number; body: string; drive: string[]; trims: string[]; weight: number };

/** New-car lineups. Weight = share of that brand's new sales. */
export const NEW_LINEUPS: Record<string, NewModel[]> = {
  Ford: [
    { model: "F-150", msrp: 56000, body: "Pickup", drive: ["4WD"], trims: ["XLT", "Lariat", "STX"], weight: 26 },
    { model: "Explorer", msrp: 45500, body: "SUV", drive: ["4WD", "RWD"], trims: ["Active", "ST-Line", "Platinum"], weight: 14 },
    { model: "Escape", msrp: 33500, body: "SUV", drive: ["AWD", "FWD"], trims: ["Active", "ST-Line", "Platinum"], weight: 15 },
    { model: "Bronco Sport", msrp: 34500, body: "SUV", drive: ["4WD"], trims: ["Big Bend", "Outer Banks", "Badlands"], weight: 11 },
    { model: "Maverick", msrp: 31000, body: "Pickup", drive: ["AWD", "FWD"], trims: ["XL", "XLT", "Lariat"], weight: 12 },
    { model: "Ranger", msrp: 39000, body: "Pickup", drive: ["4WD"], trims: ["XLT", "Lariat"], weight: 8 },
    { model: "Expedition", msrp: 69000, body: "SUV", drive: ["4WD"], trims: ["XLT", "Limited"], weight: 5 },
    { model: "Bronco", msrp: 48000, body: "SUV", drive: ["4WD"], trims: ["Big Bend", "Outer Banks", "Badlands"], weight: 6 },
    { model: "Mustang", msrp: 42000, body: "Coupe", drive: ["RWD"], trims: ["EcoBoost", "GT"], weight: 3 },
  ],
  Toyota: [
    { model: "RAV4", msrp: 34500, body: "SUV", drive: ["AWD", "FWD"], trims: ["LE", "XLE", "XLE Premium"], weight: 24 },
    { model: "Camry", msrp: 31500, body: "Sedan", drive: ["FWD", "AWD"], trims: ["LE", "SE", "XSE"], weight: 18 },
    { model: "Corolla", msrp: 25000, body: "Sedan", drive: ["FWD"], trims: ["LE", "SE", "XSE"], weight: 13 },
    { model: "Tacoma", msrp: 42500, body: "Pickup", drive: ["4WD", "RWD"], trims: ["SR5", "TRD Sport", "TRD Off-Road"], weight: 14 },
    { model: "Highlander", msrp: 47500, body: "SUV", drive: ["AWD"], trims: ["XLE", "Limited", "Platinum"], weight: 9 },
    { model: "Tundra", msrp: 58500, body: "Pickup", drive: ["4WD"], trims: ["SR5", "Limited", "Platinum"], weight: 7 },
    { model: "4Runner", msrp: 50500, body: "SUV", drive: ["4WD"], trims: ["SR5", "TRD Off-Road", "Limited"], weight: 6 },
    { model: "Grand Highlander", msrp: 52500, body: "SUV", drive: ["AWD"], trims: ["XLE", "Limited"], weight: 5 },
    { model: "Sienna", msrp: 45500, body: "Minivan", drive: ["FWD", "AWD"], trims: ["LE", "XLE"], weight: 4 },
  ],
  Hyundai: [
    { model: "Tucson", msrp: 32500, body: "SUV", drive: ["AWD", "FWD"], trims: ["SE", "SEL", "Limited"], weight: 27 },
    { model: "Elantra", msrp: 24500, body: "Sedan", drive: ["FWD"], trims: ["SE", "SEL", "Limited"], weight: 18 },
    { model: "Santa Fe", msrp: 39500, body: "SUV", drive: ["AWD", "FWD"], trims: ["SEL", "XRT", "Limited"], weight: 15 },
    { model: "Palisade", msrp: 46500, body: "SUV", drive: ["AWD", "FWD"], trims: ["SEL", "XRT", "Calligraphy"], weight: 10 },
    { model: "Kona", msrp: 27500, body: "SUV", drive: ["AWD", "FWD"], trims: ["SE", "SEL", "N Line"], weight: 12 },
    { model: "Sonata", msrp: 30500, body: "Sedan", drive: ["FWD"], trims: ["SEL", "N Line", "Limited"], weight: 7 },
    { model: "Santa Cruz", msrp: 33500, body: "Pickup", drive: ["AWD"], trims: ["SEL", "XRT"], weight: 6 },
    { model: "Venue", msrp: 22500, body: "SUV", drive: ["FWD"], trims: ["SE", "SEL"], weight: 5 },
  ],
};

/** Real manufacturer codes (first 3 VIN characters) so demo VINs decode to the right make. */
export const WMI: Record<string, string> = {
  Ford: "1FM", Toyota: "4T1", Hyundai: "5NM", Honda: "5J6", Chevrolet: "1GN", Jeep: "1C4",
  Ram: "1C6", Dodge: "2C3", Chrysler: "2C3", Nissan: "1N4", Kia: "5XY", BMW: "WBA",
  Infiniti: "JN1",
};

export const COLORS = ["White", "Black", "Silver", "Gray", "Blue", "Red", "Green", "Brown"];
export const COLOR_WEIGHTS = [26, 20, 14, 18, 9, 8, 3, 2];
