"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { isBrakePlusRequired, type BrakePlusAnswer } from "@/lib/brake-plus/form";
import { cn } from "@/lib/utils";

type Split = { salesperson_id: string; share: string; brakePlusShare: string | null };

/**
 * Yes / No question with no default: a deal can be saved without an
 * answer, but not closed. On a split deal, a Yes
 * also asks how the commission is divided (starts out the same as the deal's split).
 */
export default function BrakePlusCard({
  start,
  closedOn,
  answer,
  onAnswer,
  splits,
  onBrakePlusShare,
  salespeople,
  locked = false,
}: {
  /** The day the store started Brake Plus. */
  start: string;
  /** The day this deal first closed; null = never closed. */
  closedOn: string | null;
  answer: BrakePlusAnswer;
  onAnswer: (answer: BrakePlusAnswer) => void;
  splits: Split[];
  /** One share per split, in the same order. */
  onBrakePlusShare: (shares: (string | null)[]) => void;
  salespeople: { id: string; name: string }[];
  locked?: boolean;
}) {
  const required = isBrakePlusRequired(start, closedOn);
  const missing = required && answer === "" && !locked;
  const people = splits.filter((s) => s.salesperson_id);
  const nameOf = (id: string) => salespeople.find((sp) => sp.id === id)?.name ?? "Salesperson";

  function changeShare(idx: number, value: string) {
    // Two people: the other one gets whatever is left, so it always totals 100%.
    const n = Number(value);
    const rest =
      value.trim() !== "" && n >= 0 && n <= 100 ? String(Math.round((100 - n) * 100) / 100) : null;
    onBrakePlusShare(
      splits.map((s, i) => (i === idx ? value : rest ?? s.brakePlusShare ?? s.share))
    );
  }

  return (
    <Card
      className={cn(
        "app-panel border-border shadow-none",
        missing && "border-red-400"
      )}
    >
      <CardHeader className="border-border">
        <CardTitle className="text-lg">Brake Plus{required ? " (required to close)" : ""}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <fieldset className="space-y-2" disabled={locked}>
          <legend className="text-sm text-foreground">
            Did the customer purchase Brake Plus with this vehicle?
          </legend>
          <div className="flex gap-3">
            {(["yes", "no"] as const).map((value) => (
              <label
                key={value}
                className={cn(
                  "flex h-11 min-w-[7rem] items-center justify-center gap-2 rounded-md border px-4 text-sm font-semibold",
                  "focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2",
                  locked ? "cursor-not-allowed opacity-70" : "cursor-pointer",
                  answer === value
                    ? value === "yes"
                      ? "border-green-700 bg-green-700 text-white"
                      : "border-[var(--da-muted)] bg-[var(--da-line)] text-foreground"
                    : missing
                      ? "border-red-400 text-foreground"
                      : "border-input text-foreground"
                )}
              >
                <input
                  type="radio"
                  name="brake-plus"
                  value={value}
                  checked={answer === value}
                  onChange={() => onAnswer(value)}
                  className="h-4 w-4"
                />
                {value === "yes" ? "Yes" : "No"}
              </label>
            ))}
          </div>
          {missing && (
            <p className="text-xs text-[var(--da-red)]">
              No answer yet. You can save the deal now, but it can&apos;t be closed until you
              choose Yes or No.
            </p>
          )}
          {!required && answer === "" && (
            <p className="text-xs text-muted-foreground">
              Optional: this deal first closed before your store started Brake Plus.
            </p>
          )}
          {locked && required && closedOn !== null && answer === "" && (
            <p className="text-xs text-[var(--da-red)]">
              No answer yet. Reopen this deal, choose Yes or No, then close it again.
            </p>
          )}
        </fieldset>

        {answer === "yes" && people.length > 1 && (
          <div className="space-y-2 border-t border-border pt-4">
            <p className="text-sm font-medium text-foreground">Brake Plus commission split</p>
            <p className="text-xs text-muted-foreground">
              Starts the same as the deal split. Change it if the commission should be divided
              differently.
            </p>
            {splits.map((split, idx) =>
              split.salesperson_id ? (
                <div key={idx} className="flex items-center gap-3">
                  <label
                    htmlFor={`brake-plus-share-${idx}`}
                    className="min-w-0 flex-1 truncate text-sm text-foreground"
                  >
                    {nameOf(split.salesperson_id)}
                  </label>
                  <div className="relative w-28">
                    <Input
                      id={`brake-plus-share-${idx}`}
                      type="number"
                      min={0}
                      max={100}
                      value={split.brakePlusShare ?? split.share}
                      onChange={(e) => changeShare(idx, e.target.value)}
                      disabled={locked}
                      className="pr-7"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                      %
                    </span>
                  </div>
                </div>
              ) : null
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
