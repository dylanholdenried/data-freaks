/**
 * Dashboard pace for the public demo.
 *
 * Same math as `computePaceSnapshot` in lib/dashboard/pace.ts, but "today" is the
 * demo's frozen date instead of the real clock, so the demo's July always reads
 * "Day 25 of 27" no matter when someone opens it.
 */
import { computeNeeded, type PaceSnapshot } from "@/lib/dashboard/pace";

export function demoPaceSnapshot(
  sold: number,
  goal: number | null,
  workingDays: string[],
  /** Frozen demo date, YYYY-MM-DD. Days before it count as completed. */
  today: string
): PaceSnapshot {
  const totalWorkingDays = workingDays.length;
  const completedWorkingDays = workingDays.filter((d) => d < today).length;
  const remainingWorkingDays = Math.max(0, totalWorkingDays - completedWorkingDays);

  const paceLineToday =
    goal !== null && totalWorkingDays > 0
      ? Math.round((goal * completedWorkingDays) / totalWorkingDays)
      : null;
  const monthEndProjection =
    completedWorkingDays > 0
      ? Math.round((sold / completedWorkingDays) * totalWorkingDays)
      : null;

  return {
    totalWorkingDays,
    completedWorkingDays,
    remainingWorkingDays,
    paceLineToday,
    monthEndProjection,
    vsPace: paceLineToday !== null ? sold - paceLineToday : null,
    projectionVsGoal:
      monthEndProjection !== null && goal !== null ? monthEndProjection - goal : null,
    needed: computeNeeded(sold, goal, remainingWorkingDays),
    toGo: goal !== null ? goal - sold : null,
  };
}
