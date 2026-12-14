import { percentTone, wholePercent } from "@/lib/brake-plus/compute";

export const TONE_COLOR = {
  green: "var(--da-green)",
  yellow: "var(--bp-yellow)",
  red: "var(--da-red)",
} as const;

/** Brake Plus percent sold, colored against the goal. Null (no cars closed) is a dash. */
export default function BrakePlusPercent({ value }: { value: number | null }) {
  const tone = percentTone(value);
  if (value === null || !tone) return <span className="text-[var(--da-muted)]">—</span>;
  return (
    <span className="font-semibold" style={{ color: TONE_COLOR[tone] }}>
      {wholePercent(value)}%
    </span>
  );
}
