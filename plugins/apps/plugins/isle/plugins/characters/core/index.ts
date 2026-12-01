export { LOOKS, LOOK_NAMES, isLookName } from "./internal/looks";
export type { HairStyle, Look, LookName } from "./internal/looks";
export {
  CHARACTER_BOX,
  IDLE_FRAMES,
  STRIDE,
  STROLL_SPEED,
  TURN_SECONDS,
  WALK_FRAMES,
  characterFrame,
  createTurnTracker,
  poseKey,
  viewOf,
  walkCycle,
} from "./internal/frame";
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
export { GROUND_DEPTH, groundDistance } from "./internal/frame";
export {
  WEREWOLF_BOX,
  paintWerewolf,
  paintWerewolfShadow,
  werewolfEye,
} from "./internal/werewolf";
export type { WerewolfPace, WerewolfPose } from "./internal/werewolf";
