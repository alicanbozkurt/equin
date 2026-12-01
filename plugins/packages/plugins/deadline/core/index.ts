export { withDeadline } from "./internal/deadline";
export {
  armAwakeDeadline,
  awakeClock,
  awakeTimeoutSignal,
} from "./internal/awake-deadline";
export type {
  AwakeClock,
  AwakeDeadlineOptions,
} from "./internal/awake-deadline";
export { wallNow } from "./internal/wall-now";
export { armWallInstant } from "./internal/wall-instant";
export type { WallInstantOptions } from "./internal/wall-instant";
export type { WallClockReason } from "./internal/wall-now";
