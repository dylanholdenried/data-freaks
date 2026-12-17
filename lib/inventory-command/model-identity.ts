/**
 * Which model is an inventory car, and does it belong to a sold-deal model?
 *
 * Inventory rows carry one free-text vehicle string ("2025 Chevrolet TrailBlazer ACTIV"),
 * deals carry make + model. Matching must compare whole words, never substrings:
 * "TrailBlazer" contains "Blazer", "Grand Cherokee L" starts with "Grand Cherokee",
 * and they are different cars with different buy decisions.
 */

import { parseVehicleParts } from "./vehicle";

/**
 * Words after a model name that make it a different model, not a trim.
 * Keyed by the model's match key (see modelTokens). Only list real separate nameplates;
 * series numbers (1500, 350) and trims stay with the family.
 */
const DISTINCT_VARIANTS: Record<string, string[]> = {
  blazer: ["ev"],
  bolt: ["euv"],
  equinox: ["ev"],
  silverado: ["ev"],
  cherokee: ["l"],
  "grand cherokee": ["l"],
  wagoneer: ["l", "s"],
  "grand wagoneer": ["l"],
  navigator: ["l"],
  escalade: ["esv", "iq", "iql", "ext"],
  yukon: ["xl"],
  expedition: ["max"],
  bronco: ["sport"],
  "santa fe": ["sport"],
  outlander: ["sport"],
  rogue: ["sport"],
  eclipse: ["cross"],
  corolla: ["cross"],
  atlas: ["cross sport"],
  encore: ["gx"],
  "range rover": ["sport", "evoque", "velar"],
  discovery: ["sport"],
  transit: ["connect"],
  promaster: ["city"],
  jetta: ["gli"],
  sonata: ["hybrid"],
  mustang: ["mach e"],
  titan: ["xd"],
  niro: ["ev"],
  wrangler: ["unlimited"],
  ioniq: ["5", "6", "9"],
  a6: ["allroad"],
  a8: ["l"],
  q5: ["e"],
  q8: ["e tron"],
  "e tron": ["gt"],
  "rs e tron": ["gt"],
};

/** Words some sources add to a model name that do not change the model. */
const SAME_MODEL_WORDS = new Set(["avenir", "crossover", "cargo"]);

/** MINI lists Countryman / Clubman as "Cooper S Countryman": the body word is the model. */
const MINI_BODY_MODELS = ["countryman", "clubman", "paceman"];

const MAKE_ALIASES: Record<string, string> = {
  chevy: "chevrolet",
  chev: "chevrolet",
  vw: "volkswagen",
};

/** Comparable make: case, spaces and hyphens ignored (Mercedes Benz = Mercedes-Benz). */
export function makeMatchKey(raw: string | null | undefined): string {
  const k = (raw ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  return MAKE_ALIASES[k] ?? k;
}

/**
 * Model as whole lowercase words. Punctuation splits words (CX-5 → cx 5), heavy-duty
 * suffixes are dropped (2500HD → 2500, F-250SD → f 250), and so is "Class"
 * (GLE-Class → gle) and words in SAME_MODEL_WORDS.
 */
export function modelTokens(raw: string | null | undefined): string[] {
  const words = (raw ?? "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    let w = words[i]!;
    if (i === 0 && w === "chassis") continue;
    if (["hd", "sd", "ld", "ltd", "class"].includes(w)) continue;
    if (SAME_MODEL_WORDS.has(w)) continue;
    w = w.replace(/^(\d+)(hd|sd)$/, "$1");
    out.push(w);
  }
  return out;
}

function startsWith(have: string[], want: string[]): boolean {
  if (want.length > have.length) return false;
  return want.every((w, i) => have[i] === w);
}

export type InventoryModelIdentity = {
  /** Make as written on the vehicle string. */
  make: string | null;
  /** Model display name, including any distinct-variant words (Grand Cherokee L). */
  model: string | null;
  makeKey: string;
  tokens: string[];
  /** Trim words left after the model. */
  trimTokens: string[];
};

/** Year/make/model/trim of a vehicle string, with sibling models kept apart. */
export function inventoryModelIdentity(
  veh: string | null | undefined
): InventoryModelIdentity {
  const parts = parseVehicleParts(veh);
  const makeKey = makeMatchKey(parts.make);
  let model = parts.model;
  let tokens = modelTokens(parts.model);
  const trimWords = (parts.trim ?? "").split(/\s+/).filter(Boolean);
  let trimTokens = modelTokens(parts.trim);

  if (makeKey === "mini") {
    const all = [...tokens, ...trimTokens];
    const body = MINI_BODY_MODELS.find((b) => all.includes(b));
    if (body) {
      return {
        make: parts.make,
        model: body.charAt(0).toUpperCase() + body.slice(1),
        makeKey,
        tokens: [body],
        trimTokens: all.filter((t) => t !== body),
      };
    }
  }

  // Grow the model while the next trim words name a different model (Grand Cherokee + L).
  for (let guard = 0; guard < 3; guard++) {
    const variants = DISTINCT_VARIANTS[tokens.join(" ")] ?? [];
    const hit = variants
      .map((v) => v.split(" "))
      .filter((v) => startsWith(trimTokens, v))
      .sort((a, b) => b.length - a.length)[0];
    if (!hit) break;
    tokens = [...tokens, ...hit];
    trimTokens = trimTokens.slice(hit.length);
    // Carry the original spelling of the variant words into the display name.
    const shown: string[] = [];
    let taken = 0;
    while (taken < hit.length && trimWords.length > 0) {
      const w = trimWords.shift()!;
      shown.push(w);
      taken += modelTokens(w).length;
    }
    model = [model, ...shown].filter(Boolean).join(" ");
  }

  return { make: parts.make, model, makeKey, tokens, trimTokens };
}

/** A series number like 1500, 350, 300h: "RX" includes "RX 350", "Silverado" includes "Silverado 1500". */
const SERIES_TOKEN = /^\d{3,4}[a-z]?$/;

/**
 * Does an inventory car belong to the sold-deal model `make` + `model`?
 * Whole words only. A model with no series number also takes its series
 * (Sierra → Sierra 1500), but never a sibling model (Blazer ≠ TrailBlazer,
 * Grand Cherokee ≠ Grand Cherokee L, Bronco ≠ Bronco Sport).
 */
export function inventoryMatchesModel(
  unit: InventoryModelIdentity,
  make: string,
  model: string
): boolean {
  if (!unit.makeKey || unit.makeKey !== makeMatchKey(make)) return false;
  const want = modelTokens(model);
  if (want.length === 0) return true;
  const have = unit.tokens;
  if (have.length === 0) return false;

  if (have.join("") === want.join("")) return true;
  // Extra words may only be series numbers, or the word "Series" (Wagoneer Series II).
  if (
    startsWith(have, want) &&
    have.slice(want.length).every((t) => SERIES_TOKEN.test(t) || t === "series")
  ) {
    return true;
  }
  // BMW lists "5 Series 540i xDrive"; a deal may say "540i".
  if (
    unit.makeKey === "bmw" &&
    have.length === 2 &&
    have[1] === "series" &&
    unit.trimTokens.length > 0 &&
    unit.trimTokens[0] === want.join("")
  ) {
    return true;
  }
  return false;
}
