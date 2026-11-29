import { defineEndpoint } from "@plugins/infra/plugins/endpoints/core";

/**
 * Close a conversation (the sidebar's close), on every host. Private to this
 * plugin: the browser sends it only through `useCloseConversation`, which
 * shows it closed at click on every read. A near-duplicate of
 * `exitConversation`, to be merged.
 */
export const closeConversation = defineEndpoint({
  route: "POST /api/conversations/:id/close",
});
