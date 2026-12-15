import type { Rng } from "./rng";

/** VIN letters and digits (I, O and Q are never used). */
const VIN_CHARS = "ABCDEFGHJKLMNPRSTUVWXYZ0123456789";
const TRANSLIT: Record<string, number> = {
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9,
  S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
};
const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
/** Model-year codes, position 10. */
const YEAR_CODES: Record<number, string> = {
  2010: "A", 2011: "B", 2012: "C", 2013: "D", 2014: "E", 2015: "F", 2016: "G", 2017: "H",
  2018: "J", 2019: "K", 2020: "L", 2021: "M", 2022: "N", 2023: "P", 2024: "R", 2025: "S",
  2026: "T", 2027: "V",
};

function charValue(c: string): number {
  return /\d/.test(c) ? Number(c) : TRANSLIT[c];
}

export function vinCheckDigit(vin: string): string {
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    if (i === 8) continue;
    sum += charValue(vin[i]) * WEIGHTS[i];
  }
  const r = sum % 11;
  return r === 10 ? "X" : String(r);
}

/** True when a 17-character VIN has a correct check digit. */
export function isValidVin(vin: string): boolean {
  return /^[A-HJ-NPR-Z0-9]{17}$/.test(vin) && vinCheckDigit(vin) === vin[8];
}

/**
 * A made-up VIN with the right shape: the make's real manufacturer code, the model-year code,
 * and a valid check digit. It decodes to the right make and year but matches no real car.
 */
export function makeVin(rng: Rng, wmi: string, year: number): string {
  const body = Array.from({ length: 5 }, () => rng.pick(VIN_CHARS.split(""))).join("");
  const plant = rng.pick("ABCDEFGHJKLMNPRSTUVWXYZ".split(""));
  const serial = String(rng.int(100000, 999999));
  const yearCode = YEAR_CODES[year] ?? "R";
  const draft = `${wmi}${body}0${yearCode}${plant}${serial}`;
  return draft.slice(0, 8) + vinCheckDigit(draft) + draft.slice(9);
}
