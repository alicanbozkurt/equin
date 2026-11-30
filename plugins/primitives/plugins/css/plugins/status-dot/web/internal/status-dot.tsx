import {
  cn,
  useControlSize,
  type ControlSize,
  type DensityControlled,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import {
  STATUS_TONE_FILL,
  STATUS_TONE_RING,
  type StatusTone,
} from "./status-tone";

/**
 * How a dot is painted — a status TONE, or (for a colour that is not a status:
 * a tag's colour, a categorical series) a raw class in one of two arms:
 *
 * - **`{ tone, hollow? }`** — a status: what it means (`live`, `success`, …),
 *   coloured by `status-tone`. Every status vocabulary paints this way, so one
 *   meaning has one colour across the app. `hollow` draws the tone as a ring.
 * - **`{ colorClass }`** — a FILLED dot: the class paints its background
 *   (`bg-success`, `bg-warning/40`, …).
 * - **`{ ringClass }`** — a HOLLOW dot: a 1px ring with a transparent centre;
 *   the class paints the ring (`border-muted-foreground`, …). A status that is
 *   not live (not started yet, finished, gone) reads as an outline beside the
 *   filled dots of the ones that are.
 *
 * A union, not two optional props, so a dot that is both or neither does not
 * compile. It is also the shape a status vocabulary maps to (a
 * `Record<Status, StatusDotPaint>`), spread straight onto `<StatusDot>`.
 */
export type StatusDotPaint =
  | {
      tone: StatusTone;
      hollow?: boolean;
      colorClass?: never;
      ringClass?: never;
    }
  | { colorClass: string; ringClass?: never; tone?: never }
  | { ringClass: string; colorClass?: never; tone?: never };

export type StatusDotProps = DensityControlled &
  StatusDotPaint & {
    className?: string;
  };

/** Diameter per density tier: the density token group's `--status-dot-*`. */
const SIZE_MAP: Record<ControlSize, string> = {
  xs: "size-status-dot-xs",
  sm: "size-status-dot-sm",
  md: "size-status-dot-md",
  lg: "size-status-dot-lg",
};

/**
 * The classes that paint `paint` onto a dot-shaped element: the fill, or a 1px
 * transparent-centred ring. For a surface that draws its own dot element (an
 * avatar's presence overlay) and must read the same status vocabulary as
 * `StatusDot`.
 */
export function statusDotPaintClass(paint: StatusDotPaint): string {
  if (paint.tone != null)
    return paint.hollow === true
      ? cn("border bg-transparent", STATUS_TONE_RING[paint.tone])
      : STATUS_TONE_FILL[paint.tone];
  return paint.ringClass != null
    ? cn("border bg-transparent", paint.ringClass)
    : paint.colorClass;
}

/** The paint half of the props (the union, without `className`). */
function paintOf(props: StatusDotProps): StatusDotPaint {
  if (props.tone != null) return { tone: props.tone, hollow: props.hollow };
  if (props.ringClass != null) return { ringClass: props.ringClass };
  return { colorClass: props.colorClass };
}

/**
 * `inline-block` is what makes the size real everywhere.
 *
 * A dot has no content, so as a plain inline box its width and height are
 * ignored and it renders as nothing at all — which is exactly what happened
 * beside a chip's label, where the dot sits in the badge's truncating text span
 * rather than in a flex row. Every visible use happened to land in a flex
 * container, which blockifies the box and gives it back its size, so the failure
 * only showed up where a caller composed it into running text. Declaring the
 * box here means the dot carries its own size into either context (a flex or
 * grid item blockifies `inline-block` → `block`, so nothing changes for the
 * callers that already worked), and `align-middle` centres it on the text it
 * follows instead of hanging it off the baseline.
 *
 * A hollow dot's ring is drawn INSIDE its diameter (border-box), so a ring and
 * a filled dot at one density are the same size.
 */
export function StatusDot(props: StatusDotProps) {
  const size = useControlSize();
  return (
    <span
      className={cn(
        "inline-block shrink-0 rounded-full align-middle",
        SIZE_MAP[size],
        statusDotPaintClass(paintOf(props)),
        props.className,
      )}
    />
  );
}
