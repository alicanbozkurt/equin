// Shared CLI machinery, not a command (no default export): the release
// launcher's boot steps that need a desktop host's `machine` barrels, which
// `bin/` may not import (bin/launch.ts dynamic-imports this barrel after its
// env is in place).
export {
  releaseBundlePg,
  upgradeReleaseCluster,
} from "./internal/release-pg-upgrade";
