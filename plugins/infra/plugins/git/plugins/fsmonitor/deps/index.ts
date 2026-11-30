// The git the checkouts' fsmonitor daemons run, installed on demand.
// Host-only, like every `deps/` barrel; collected into infra/deps' registry
// through the `default` array.
import { fsmonitorGit } from "./internal/fsmonitor-git";

export {
  fsmonitorGit,
  fsmonitorGitBinary,
  FSMONITOR_GIT_VERSION,
} from "./internal/fsmonitor-git";

export default [fsmonitorGit];
