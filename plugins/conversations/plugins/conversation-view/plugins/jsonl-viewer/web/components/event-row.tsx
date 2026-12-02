import { useRef } from "react";
import {
  OnScreenScope,
  useBoxOnScreen,
} from "@plugins/network/plugins/live/plugins/live-state/web";
import type { JsonlEvent } from "@plugins/conversations/plugins/transcript-source/core";
import { rowActionsAnchor } from "@plugins/primitives/plugins/row-actions/web";
import { JsonlViewer } from "../slots";
import { EventActionProvider } from "@plugins/conversations/plugins/conversation-view/plugins/jsonl-viewer/plugins/row-actions/web";
import { eventKey } from "@plugins/conversations/plugins/conversation-view/plugins/jsonl-viewer/core";
import { RowMarkdownProvider } from "./row-markdown-context";
import { HostedContextProvider, type ContextMember } from "./hosted-context";

/**
 * `data-event-key` is content identity: what anything finding or remembering a
 * row uses. A row carries no position — older pages land ABOVE the rows drawn,
 * so a position would change on every drawn row each landing and re-render
 * them all (a ~265 ms landing at 250 rows, 2026-12-02).
 *
 * `hosted`: the context run folded into this row (its renderer declared
 * `hostsContext`), handed to the renderer through `useHostedContext()`.
 *
 * `standIn`: the event is not in the transcript yet — a sent turn's echo
 * (`EchoRow`) drawn through the renderer its real row will use. It carries no
 * row identity (nothing may anchor or restore a reading position on a row that
 * is about to be replaced) and its actions are inert: they would act on a line
 * the transcript does not hold yet. Its action box is still drawn, so the text
 * wraps exactly as it will once the real row takes over. The rest of the row
 * stays live — a thought being written opens like any card.
 *
 */
export function EventRow({
  event,
  hosted,
  standIn = false,
}: {
  event: JsonlEvent;
  hosted?: readonly ContextMember[];
  standIn?: boolean;
}) {
  // Every loaded event is mounted (no windowing), so the reads of a row
  // scrolled away — its chips' stats, its previews — hold no page while it is
  // off screen (live-state's `OnScreenScope`).
  const box = useRef<HTMLDivElement>(null);
  const onScreen = useBoxOnScreen(box);
  const dispatch = <JsonlViewer.EventRenderer.Dispatch event={event} />;
  const identity = standIn ? {} : { "data-event-key": eventKey(event) };
  return (
    <EventActionProvider event={event} inert={standIn}>
      <RowMarkdownProvider>
        <div ref={box} className={rowActionsAnchor} {...identity}>
          <OnScreenScope onScreen={onScreen}>
            {hosted ? (
              <HostedContextProvider members={hosted}>
                {dispatch}
              </HostedContextProvider>
            ) : (
              dispatch
            )}
          </OnScreenScope>
        </div>
      </RowMarkdownProvider>
    </EventActionProvider>
  );
}
