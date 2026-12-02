import { Log } from "@plugins/primitives/plugins/log-channels/server";

/** The upgrader's log channel, created once: a second `Log.channel` of the same id throws. */
export const majorUpgradeLog = Log.channel("major-upgrade");
