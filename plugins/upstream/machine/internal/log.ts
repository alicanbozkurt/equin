import { Log } from "@plugins/primitives/plugins/log-channels/server";

/** The `upstream` log channel: one per process, shared by this half's jobs. */
export const upstreamLog = Log.channel("upstream");
