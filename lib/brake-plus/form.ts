/** Brake Plus question on the New Deal and Update Deal forms. */

/** "" = nobody has answered. There is deliberately no default. */
export type BrakePlusAnswer = "" | "yes" | "no";

export function answerFromDb(value: boolean | null): BrakePlusAnswer {
  return value === null ? "" : value ? "yes" : "no";
}

export function answerToDb(value: BrakePlusAnswer): boolean | null {
  return value === "" ? null : value === "yes";
}

/**
 * Required to close any deal at a Brake Plus store, whenever the car was sold. The one
 * exception: a deal that first closed before the store started (closedOn is that date).
 */
export function isBrakePlusRequired(start: string | null, closedOn: string | null): boolean {
  return start !== null && (closedOn === null || closedOn >= start);
}

type SplitInput = { salesperson_id: string; share: string; brakePlusShare: string | null };

function commissionIsSplit(answer: BrakePlusAnswer, splits: SplitInput[]): boolean {
  return answer === "yes" && splits.filter((s) => s.salesperson_id).length > 1;
}

/** Checks before CLOSING a deal. Saving only needs brakePlusSplitErrors. */
export function brakePlusErrors(
  start: string | null,
  closedOn: string | null,
  answer: BrakePlusAnswer,
  splits: SplitInput[]
): string[] {
  if (start === null) return [];
  if (answer === "") {
    return isBrakePlusRequired(start, closedOn) ? ["Brake Plus: choose Yes or No"] : [];
  }
  return brakePlusSplitErrors(answer, splits);
}

/** The commission split must add up, whenever one was typed in. */
export function brakePlusSplitErrors(answer: BrakePlusAnswer, splits: SplitInput[]): string[] {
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
