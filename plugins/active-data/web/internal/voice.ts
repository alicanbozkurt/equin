import { createContext, useContext } from "react";

/**
 * Who wrote the text an active-data host is drawing. An agent's tag is its
 * offer (a `<go>` the user can pick); the same tag in a user's message is that
 * offer accepted, drawn by the tag's `echo` — the syntax is the same, the
 * author is the difference. Set by `ActiveDataMarkdown`, read by the markdown
 * enhancer and the inline tag it pairs.
 */
export type ActiveDataVoice = "agent" | "user";

export const ActiveDataVoiceContext = createContext<ActiveDataVoice>("agent");

export function useActiveDataVoice(): ActiveDataVoice {
  return useContext(ActiveDataVoiceContext);
}
