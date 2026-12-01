/** How the island decides whether snow lies on it: by the calendar, or held on or off. */
export const SNOW_SETTINGS = ["auto", "on", "off"] as const;
export type SnowSetting = (typeof SNOW_SETTINGS)[number];

/** The setting a stored config value names. */
export function snowSettingOf(v: string): SnowSetting {
  const s = SNOW_SETTINGS.find((x) => x === v);
  if (!s) throw new Error(`isle: unknown snow setting "${v}"`);
  return s;
}

/**
 * Whether it is the snow season at `d` (local time) — all of December — and
 * when that next changes: the instant a reader re-reads the calendar.
 */
export function snowSeasonAt(d: Date): {
  readonly snow: boolean;
  readonly next: Date;
} {
  const snow = d.getMonth() === 11;
  // 1 January after a December, else this year's 1 December (local midnight)
  const next = snow
    ? new Date(d.getFullYear() + 1, 0, 1)
    : new Date(d.getFullYear(), 11, 1);
  return { snow, next };
}
