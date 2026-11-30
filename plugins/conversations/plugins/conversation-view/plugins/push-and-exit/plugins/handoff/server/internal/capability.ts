import { Mandate } from "@plugins/tasks/plugins/orchestration/plugins/mandate/server";
import { sessionHandoff } from "@plugins/conversations/plugins/conversation-view/plugins/push-and-exit/plugins/capabilities/core";

/** No Mandate line: `handoff` appears only when granted, and its description
 * says when to use it. */
export const sessionHandoffCapability = Mandate.Capability({
  cap: sessionHandoff,
  describe: () => null,
});
