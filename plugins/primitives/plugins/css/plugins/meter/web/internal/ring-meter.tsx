import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { clamp01, type MeterTone } from "./meter";

export interface RingMeterProps {
  /** The filled fraction, 0..1. Clamped when drawn: over 1 draws full. */
  value: number;
  /** The accessible name (`aria-label`). */
  label: string;
  tone?: MeterTone;
  /** `aria-valuetext`: the reading in words ("120 GB of 500 GB"). */
  valueText?: string;
  /** Tooltip over the ring. */
  title?: string;
  /** Sizing from the caller (`size-sidebar-icon`); the ring is square and
   *  1em by default, so it sits as a glyph would. */
  className?: string;
}

/** The ring's stroke colour per tone: {@link Meter}'s fills, as strokes. */
const STROKE_CLASS: Record<MeterTone, string> = {
  default: "stroke-primary-text",
  success: "stroke-success",
  warning: "stroke-warning",
  destructive: "stroke-destructive",
  muted: "stroke-muted-foreground/50",
};

/** In viewBox units (24): the stroke and the radius that keeps it inside. */
const STROKE = 3.5;
const RADIUS = 12 - STROKE / 2;

/**
 * The meter as a ring — the same reading as {@link Meter}, drawn where there
 * is a glyph's room and no width for a bar (an icon rail): the translucent
 * track as a full circle, filled clockwise from 12 o'clock to `value`.
 */
export function RingMeter({
  value,
  label,
  tone = "default",
  valueText,
  title,
  className,
}: RingMeterProps) {
  const shown = clamp01(value);
  return (
    <svg
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(shown * 100)}
      aria-valuetext={valueText}
      viewBox="0 0 24 24"
      fill="none"
      className={cn("size-[1em] shrink-0 -rotate-90", className)}
    >
      {title === undefined ? null : <title>{title}</title>}
      <circle
        cx={12}
        cy={12}
        r={RADIUS}
        strokeWidth={STROKE}
        className="stroke-foreground/10"
      />
      {/* `pathLength` 1: the dash is the fraction itself. */}
      <circle
        data-meter-fill=""
        cx={12}
        cy={12}
        r={RADIUS}
        strokeWidth={STROKE}
        strokeLinecap="round"
        pathLength={1}
        strokeDasharray={`${shown} 1`}
        className={cn(
          "transition-[stroke-dasharray] duration-300 ease-out motion-reduce:transition-none",
          STROKE_CLASS[tone],
          shown === 0 && "hidden",
        )}
      />
    </svg>
  );
}
