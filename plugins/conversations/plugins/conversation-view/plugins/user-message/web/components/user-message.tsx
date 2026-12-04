import type { ReactNode } from "react";
import { ActiveDataMarkdown } from "@plugins/active-data/web";
import { ContentScope } from "@plugins/primitives/plugins/select-scope/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";

/**
 * One block of a user turn's text, on the same read path as an agent's reply
 * (`ActiveDataMarkdown`, user voice): markdown with the line breaks typed
 * kept, every token the composer drew (a `<ui-context>` chip, an id, a
 * pasted image or block) drawn by the same family, a `<go>` written back as
 * its echo — or the verbatim string when `raw`.
 */
export function UserMessageText({
  text,
  raw = false,
}: {
  text: string;
  raw?: boolean;
}) {
  return (
    <Text
      as="div"
      variant="body"
      className={raw ? "whitespace-pre-wrap break-words" : "break-words"}
    >
      {raw ? text : <ActiveDataMarkdown voice="user" text={text} breaks />}
    </Text>
  );
}

/**
 * The user turn's card: the shape group's card corners, the thread-card pad
 * (density `padThreadCard*`) and the palette's `messageCard` fill and border —
 * each defaulting to the `rounded-md`, `md` × `sm` pad, page fill and 60%
 * hairline it always wore. Shared by the transcript's user row and the
 * optimistic pending turn, so a sent message looks the same before and after
 * the transcript confirms it.
 */
export function UserMessageCard({ children }: { children: ReactNode }) {
  return (
    <ContentScope>
      <div className="relative rounded-card border border-message-card-border bg-message-card p-thread-card">
        {children}
      </div>
    </ContentScope>
  );
}
