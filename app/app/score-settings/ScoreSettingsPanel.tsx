"use client";

import { useState, useTransition } from "react";
import { cn } from "@/lib/utils";
import {
  SCORE_PRESETS,
  SCORE_SETTING_LIMITS as L,
  validateStoreSettings,
  type StoreScoreSettings,
} from "@/lib/score-settings/settings";
import { resetStoreScoreSettings, saveStoreScoreSettings } from "./actions";

type Props = {
  /** The page showing the panel. Profit Center scores whatever dates are picked. */
  page: "buy-sheet" | "profit-center";
  /** False when the group does not have Acquire, so it never sees the Buy Sheet. */
  hasBuySheet: boolean;
  storeId: string;
  storeLabel: string;
  value: StoreScoreSettings;
  groupDefault: StoreScoreSettings;
  /** This store has saved its own settings. */
  hasOwn: boolean;
  /** The sliders differ from what is saved. */
  dirty: boolean;
  onChange: (next: StoreScoreSettings | null) => void;
  /** null means the store went back to the group default. */
  onSaved: (storeId: string, next: StoreScoreSettings | null) => void;
};

type WeightKey = "weightFront" | "weightBack" | "weightTurn" | "weightTrade";

const WEIGHTS: { key: WeightKey; label: string }[] = [
  { key: "weightFront", label: "Front gross" },
  { key: "weightBack", label: "Back gross" },
  { key: "weightTurn", label: "Turn" },
  { key: "weightTrade", label: "Trade-ins" },
];

function Slider({
  id,
  label,
  shown,
  hint,
  value,
  min,
  max,
  step,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  shown: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <div className="bs-slider">
      <label htmlFor={id}>
        <span>{label}</span>
        <b>{shown}</b>
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={shown}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {hint ? <small id={`${id}-hint`}>{hint}</small> : null}
    </div>
  );
}

export default function ScoreSettingsPanel({
  page,
  hasBuySheet,
  storeId,
  storeLabel,
  value,
  groupDefault,
  hasOwn,
  dirty,
  onChange,
  onSaved,
}: Props) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const sum = WEIGHTS.reduce((a, w) => a + value[w.key], 0);
  const share = (v: number) => (sum > 0 ? `${Math.round((100 * v) / sum)}%` : "0%");
  const problem = validateStoreSettings(value);
  const onBuySheet = page === "buy-sheet";
  const usedIn = hasBuySheet ? "the Buy Sheet and Profit Center" : "Profit Center";

  const presets: { label: string; weights: number[] }[] = [
    { label: "Group default", weights: WEIGHTS.map((w) => groupDefault[w.key]) },
    ...SCORE_PRESETS,
  ];

  function set(patch: Partial<StoreScoreSettings>) {
    setMessage(null);
    onChange({ ...value, ...patch });
  }

  function save() {
    startTransition(async () => {
      const res = await saveStoreScoreSettings(storeId, value);
      if (res.ok) onSaved(storeId, value);
      setMessage(
        res.ok
          ? {
              ok: true,
              text: `Saved. ${storeLabel} now uses these in ${usedIn}.`,
            }
          : { ok: false, text: res.error }
      );
    });
  }

  function reset() {
    startTransition(async () => {
      const res = await resetStoreScoreSettings(storeId);
      if (res.ok) onSaved(storeId, null);
      setMessage(
        res.ok
          ? { ok: true, text: `${storeLabel} is back on the group default.` }
          : { ok: false, text: res.error }
      );
    });
  }

  return (
    <section id="bs-settings" className="pc-panel bs-set" aria-labelledby="bs-set-title">
      <h2 id="bs-set-title">What makes a good car at {storeLabel}</h2>
      <p className="bs-sub">
        Start from a preset, then adjust. The lists update as you move the sliders. Once
        you save, {storeLabel} uses these for everyone, in {usedIn}.
      </p>
      <div className="pc-pill-row">
        {presets.map((p) => {
          const active = WEIGHTS.every((w, i) => value[w.key] === p.weights[i]);
          return (
            <button
              key={p.label}
              type="button"
              className={cn("pc-pill", active && "is-active")}
              aria-pressed={active}
              disabled={pending}
              onClick={() =>
                set({
                  weightFront: p.weights[0]!,
                  weightBack: p.weights[1]!,
                  weightTurn: p.weights[2]!,
                  weightTrade: p.weights[3]!,
                })
              }
            >
              {p.label}
            </button>
          );
        })}
      </div>
      <div className="bs-sliders">
        {WEIGHTS.map((w) => (
          <Slider
            key={w.key}
            id={`bs-${w.key}`}
            label={w.label}
            shown={share(value[w.key])}
            value={value[w.key]}
            min={L.weight.min}
            max={L.weight.max}
            step={5}
            disabled={pending}
            onChange={(v) => set({ [w.key]: v })}
          />
        ))}
        {hasBuySheet ? (
          <>
            <Slider
              id="bs-line"
              label="Score line"
              shown={String(value.scoreLine)}
              hint={
                onBuySheet
                  ? "Cars must score at least this to make the sheet"
                  : "Buy Sheet only: the score a car needs to make the sheet"
              }
              value={value.scoreLine}
              min={L.scoreLine.min}
              max={L.scoreLine.max}
              step={5}
              disabled={pending}
              onChange={(v) => set({ scoreLine: v })}
            />
            <Slider
              id="bs-days"
              label="Days of supply"
              shown={String(value.daysSupply)}
              hint={
                onBuySheet
                  ? "How much of each car to keep on the lot"
                  : "Buy Sheet only: how much of each car to keep on the lot"
              }
              value={value.daysSupply}
              min={L.daysSupply.min}
              max={L.daysSupply.max}
              step={5}
              disabled={pending}
              onChange={(v) => set({ daysSupply: v })}
            />
          </>
        ) : null}
        <Slider
          id="bs-min"
          label="Sales needed for a score"
          shown={String(value.minVolume)}
          hint={
            onBuySheet
              ? "Cars you sold fewer of than this in 12 months get no score"
              : "Cars you sold fewer of than this in the dates shown get no score"
          }
          value={value.minVolume}
          min={L.minVolume.min}
          max={L.minVolume.max}
          step={1}
          disabled={pending}
          onChange={(v) => set({ minVolume: v })}
        />
      </div>
      <div className="bs-set-foot">
        <button
          type="button"
          className="pc-pill is-active"
          disabled={pending || !dirty || problem != null}
          onClick={save}
        >
          {pending ? "Saving…" : `Save for ${storeLabel}`}
        </button>
        {dirty ? (
          <button
            type="button"
            className="pc-pill"
            disabled={pending}
            onClick={() => {
              setMessage(null);
              onChange(null);
            }}
          >
            Undo changes
          </button>
        ) : hasOwn ? (
          <button type="button" className="pc-pill" disabled={pending} onClick={reset}>
            Use group default
          </button>
        ) : null}
        <p role="status" className={cn(message && !message.ok && "is-bad")}>
          {dirty
            ? (problem ?? message?.text ?? "Not saved yet. Only you see these changes.")
            : (message?.text ??
              (hasOwn
                ? `${storeLabel} uses its own settings.`
                : `${storeLabel} follows the group default.`))}
        </p>
      </div>
    </section>
  );
}
