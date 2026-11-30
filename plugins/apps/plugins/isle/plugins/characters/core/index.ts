export { LOOKS, LOOK_NAMES, isLookName } from "./internal/looks";
export type { HairStyle, Look, LookName } from "./internal/looks";
export {
  CHARACTER_BOX,
  IDLE_FRAMES,
  TURN_SECONDS,
  WALK_FRAMES,
  characterFrame,
  createTurnTracker,
  poseKey,
  viewOf,
  walkCycle,
} from "./internal/frame";
export {
  GROUND_DEPTH,
  JOG_PACE,
  STRIDE,
  STROLL_SPEED,
  groundDistance,
} from "./internal/gait";
export type {
  CharacterFrame,
  CharacterLayer,
  CharacterPose,
  CharacterState,
  CharacterView,
  TurnMemory,
  ViewFlip,
} from "./internal/frame";
export { paintCharacterPose, paintCharacterShadow } from "./internal/paint";
export {
  WEREWOLF_BOX,
  paintWerewolf,
  paintWerewolfShadow,
  werewolfEye,
} from "./internal/werewolf";
export type { WerewolfPace, WerewolfPose } from "./internal/werewolf";
