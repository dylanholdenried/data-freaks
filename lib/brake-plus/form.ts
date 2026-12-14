/** Brake Plus question on the New Deal and Update Deal forms. */

/** "" = nobody has answered. There is deliberately no default. */
export type BrakePlusAnswer = "" | "yes" | "no";

export function answerFromDb(value: boolean | null): BrakePlusAnswer {
  return value === null ? "" : value ? "yes" : "no";
}

export function answerToDb(value: BrakePlusAnswer): boolean | null {
  return value === "" ? null : value === "yes";
}

/** Required from the store's first Brake Plus sale date on. Older deals may answer, but need not. */
export function isBrakePlusRequired(start: string | null, saleDate: string): boolean {
  return start !== null && (!saleDate || saleDate >= start);
}

type SplitInput = { salesperson_id: string; share: string; brakePlusShare: string | null };

function commissionIsSplit(answer: BrakePlusAnswer, splits: SplitInput[]): boolean {
  return answer === "yes" && splits.filter((s) => s.salesperson_id).length > 1;
}

export function brakePlusErrors(
  start: string | null,
  saleDate: string,
  answer: BrakePlusAnswer,
  splits: SplitInput[]
): string[] {
  if (start === null) return [];
  if (answer === "") {
    return isBrakePlusRequired(start, saleDate) ? ["Brake Plus: choose Yes or No"] : [];
  }
  // Nothing typed = the commission follows the deal split, which has its own 100% check.
  if (!commissionIsSplit(answer, splits) || splits.every((s) => s.brakePlusShare === null)) return [];
  const shares = splits
    .filter((s) => s.salesperson_id)
    .map((s) => (s.brakePlusShare ?? s.share).trim());
  if (shares.some((s) => s === "" || !(Number(s) >= 0 && Number(s) <= 100))) {
    return ["Brake Plus commission: enter a percentage from 0 to 100 for each salesperson"];
  }
  const total = shares.reduce((sum, s) => sum + Number(s), 0);
  return Math.abs(total - 100) >= 0.1
    ? [`Brake Plus commission split must total 100% (currently ${Math.round(total)}%)`]
    : [];
}

/** Null = follow the deal's own split. */
export function brakePlusPercentToDb(
  split: SplitInput,
  answer: BrakePlusAnswer,
  splits: SplitInput[]
): number | null {
  if (!commissionIsSplit(answer, splits) || split.brakePlusShare === null) return null;
  return Number(split.brakePlusShare);
}
