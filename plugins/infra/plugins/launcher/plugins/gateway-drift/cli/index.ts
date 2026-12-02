// Shared CLI machinery, not a command (no default export): main's gateway as
// `./equin start` installs it (derived by the served slot's code, never in the
// caller's process), and main's follow-main restart of it (run by
// the convergence run, `./equin build --allow-main --converge`).
export {
  completeGatewaySwitch,
  followMainGateway,
  withGatewayFollowLock,
} from "./internal/follow";
export type { FollowResult, GatewayFollowOutcome } from "./internal/follow";
export { followMainGatewayInServedMain } from "./internal/served-follow";
export {
  deriveStartLaunch,
  prepareMainGatewayInServedMain,
  StartLaunchModeSchema,
} from "./internal/start-launch";
export type {
  StartLaunch,
  StartLaunchMode,
  StartLaunchResult,
} from "./internal/start-launch";
