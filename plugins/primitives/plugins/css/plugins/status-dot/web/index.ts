import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";

export {
  StatusDot,
  statusDotPaintClass,
  type StatusDotProps,
  type StatusDotPaint,
} from "./internal/status-dot";
export {
  STATUS_TONE_BADGE,
  STATUS_TONE_FILL,
  STATUS_TONE_RING,
  STATUS_TONE_TEXT,
  type StatusTone,
} from "./internal/status-tone";

export default {
  description:
    "Status-indicator dot primitive: a rounded inline-block span painted from a status tone (live / attention / success / failed / neutral / faint — the one status colour vocabulary, also as badge variant and text colour) or, for a colour that is not a status, a raw PaintClass (badge/core's paintClass, which refuses a status colour at compile time) either FILLED (colorClass) or as a HOLLOW 1px ring (ringClass), so an empty dot keeps its size in running text as well as in a flex row. A moving tone (a state in motion, e.g. an agent working) draws the spinning working glyph instead, and pulses where a surface paints its own dot (statusDotPaintClass). Its diameter follows the ambient ControlSize through the density group's status-dot tokens (defaults: xs 4px, sm 6px, md 8px, lg 10px).",
  contributions: [],
} satisfies PluginDefinition;
