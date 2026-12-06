// Forking main's database into a checkout's, replacing it when asked. No
// default export: shared CLI machinery, not a command declaration — what
// `./equin db fork [--replace]` runs, and what `./equin build` runs when
// the worktree's database applied a migration this branch rewrote.
export { forkFromMain } from "./internal/fork-from-main";
export type { ForkFromMain } from "./internal/fork-from-main";
export { moveToOwnCluster } from "./internal/move-to-cluster";
