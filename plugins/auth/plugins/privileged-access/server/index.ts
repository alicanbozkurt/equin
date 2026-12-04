import {
  sinkHandler,
  type ServerPluginDefinition,
} from "@plugins/framework/plugins/server-core/core";
import { ExcludeFromFork } from "@plugins/database/plugins/admin/server";
import { mainWriteWatchSink } from "@plugins/infra/plugins/endpoints/core";
import { _mainWriteWatch } from "./internal/tables";
import { recordMainWriteDetached } from "./internal/record";
import { mainWriteWatchServed } from "./internal/resources";

export default {
  description:
    "Main's write gate, watch mode (phase 1): records every owner-only write main's backend would refuse once the gate enforces — no browser behind it, on a route declaring no agentWrite — into main_write_watch, one counted row per method, route, caller and user agent, served as the privileged-access.main-write-watch live collection.",
  contributions: [
    ...mainWriteWatchServed.declare,
    ExcludeFromFork({
      table: _mainWriteWatch,
      reason:
        "main's own watch list (only main's backend records it): a worktree fork would show main's rows as its own",
    }),
  ],
  // A `sinkHandlers` entry: attached by the framework in every boot mode, and
  // a watched write emitted before it attached is replayed.
  sinkHandlers: [
    sinkHandler(mainWriteWatchSink, () => recordMainWriteDetached),
  ],
} satisfies ServerPluginDefinition;
