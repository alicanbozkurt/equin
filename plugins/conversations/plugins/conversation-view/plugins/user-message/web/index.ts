import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";

export { UserMessageCard, UserMessageText } from "./components/user-message";

export default {
  description:
    "The user turn's standard look: <UserMessageCard> (the message-card chrome) and <UserMessageText> (the turn's text on the same read path as an agent's reply — ActiveDataMarkdown in the user's voice: markdown with the line breaks typed kept, every token the composer drew — a chip, a pasted image or block — drawn by the same family, a <go> written back as its echo). Shared by the transcript's user-text row and the optimistic pending-turn card, so a message looks the same before and after it is confirmed.",
  contributions: [],
} satisfies PluginDefinition;
