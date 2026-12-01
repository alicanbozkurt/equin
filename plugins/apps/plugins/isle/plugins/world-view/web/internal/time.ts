import { useEffect, useState } from "react";
import type { TimeOfDay } from "@plugins/apps/plugins/isle/plugins/renderer/web";
import { dayPhaseAt, snowSeasonAt, type SnowSetting } from "../../core";

/**
 * The island's time of day: the override, or the clock's — read from `Date`,
 * then re-read once at the next phase boundary (one one-shot timeout, re-armed
 * at each boundary; never an interval).
 */
export function useTimeOfDay(override: TimeOfDay | "auto"): TimeOfDay {
  const [clock, setClock] = useState(() => dayPhaseAt(new Date()).phase);
  useEffect(() => {
    if (override !== "auto") return;
    let timer = 0;
    const arm = () => {
      const now = new Date();
      const p = dayPhaseAt(now);
      setClock(p.phase);
      timer = window.setTimeout(
        arm,
        Math.max(1000, p.next.getTime() - now.getTime() + 500),
      );
    };
    arm();
    return () => window.clearTimeout(timer);
  }, [override]);
  return override === "auto" ? clock : override;
}

/** The longest one timeout waits: a browser's timer cannot hold a month (2³¹ ms ≈ 24.8 days). */
const SEASON_WAIT_MAX = 12 * 3600_000;

/**
 * Whether snow lies on the island: the setting, or the calendar's — read from
 * `Date`, then re-read at the season's next change (one one-shot timeout,
 * re-armed at most every twelve hours; never an interval).
 */
export function useSnow(setting: SnowSetting): boolean {
  const [calendar, setCalendar] = useState(() => snowSeasonAt(new Date()).snow);
  useEffect(() => {
    if (setting !== "auto") return;
    let timer = 0;
    const arm = () => {
      const now = new Date();
      const s = snowSeasonAt(now);
      setCalendar(s.snow);
      timer = window.setTimeout(
        arm,
        Math.min(
          SEASON_WAIT_MAX,
          Math.max(1000, s.next.getTime() - now.getTime() + 500),
        ),
      );
    };
    arm();
    return () => window.clearTimeout(timer);
  }, [setting]);
  return setting === "auto" ? calendar : setting === "on";
}
