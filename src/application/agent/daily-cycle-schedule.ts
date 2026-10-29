export interface DailyCycleSchedule {
  hourUtc: number;
  minuteUtc: number;
  lookbackDays: number;
  experimentDays: number;
}

export const DEFAULT_DAILY_CYCLE_SCHEDULE: DailyCycleSchedule = {
  hourUtc: 5,
  minuteUtc: 0,
  lookbackDays: 7,
  experimentDays: 7,
};

function iso(ms: number): string { return new Date(ms).toISOString(); }

export function dailyCycleWindow(now: string, schedule: DailyCycleSchedule = DEFAULT_DAILY_CYCLE_SCHEDULE) {
  const nowMs = Date.parse(now);
  if (!Number.isFinite(nowMs)) throw new Error("Invalid daily cycle timestamp");
  const day = 86_400_000;
  return {
    now: iso(nowMs),
    baselineFrom: iso(nowMs - schedule.lookbackDays * day),
    baselineTo: iso(nowMs),
    testFrom: iso(nowMs),
    testTo: iso(nowMs + schedule.experimentDays * day),
  };
}

export function nextDailyRun(now: string, schedule: DailyCycleSchedule = DEFAULT_DAILY_CYCLE_SCHEDULE): string {
  const d = new Date(now);
  if (!Number.isFinite(d.getTime())) throw new Error("Invalid daily cycle timestamp");
  const candidate = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), schedule.hourUtc, schedule.minuteUtc);
  return iso(candidate > d.getTime() ? candidate : candidate + 86_400_000);
}
