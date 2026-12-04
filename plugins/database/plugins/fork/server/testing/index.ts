// A suite of another plugin whose code enqueues the fork job (a worktree
// workspace's DB fork) registers this plugin's jobs through here: the barrel
// is named by this plugin's own literal import, so the suite's test digest
// holds exactly it.
export { registerForkJobs } from "./register-fork-jobs";
