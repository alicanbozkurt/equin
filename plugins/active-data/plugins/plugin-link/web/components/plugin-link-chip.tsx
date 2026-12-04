import { paneTarget } from "@plugins/primitives/plugins/pane/web";
import { PaneChip } from "@plugins/primitives/plugins/pane/plugins/pane-chip/web";
import type { PluginNode } from "@plugins/plugin-meta/plugins/plugin-view/web";
import { pluginViewPane } from "@plugins/plugin-meta/plugins/plugin-view/web";
import { useJsonlConversationId } from "@plugins/conversations/plugins/conversation-view/plugins/jsonl-viewer/web";
import { pluginConvSidePane } from "../panes";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";

const widgetsIcon = symbol("widgets");

/**
 * Pure renderer, reachable ONLY on a claim — `value` is a resolved plugin, so
 * there is no "unknown plugin" branch here and no hand-rolled `<code>` fallback.
 * When the token does not resolve, `usePluginClaim` declines and the host's
 * arbitration chain owns what renders instead.
 */
export function PluginLinkChip({
  content,
  value,
}: {
  content: string;
  value: PluginNode;
}) {
  // Drawn in a conversation's transcript, the plugin opens as a narrow side
  // column beside it; anywhere else, as the full plugin view.
  const inTranscript = useJsonlConversationId() !== null;
  const resolvedId = value.id;

  return (
    <PaneChip
      target={
        inTranscript
          ? paneTarget(pluginConvSidePane, { pluginId: resolvedId })
          : paneTarget(pluginViewPane, { pluginId: resolvedId })
      }
      tooltip={value.description ?? resolvedId}
      leading={<Icon icon={widgetsIcon} className="text-muted-foreground" />}
      mono
    >
      {content}
    </PaneChip>
  );
}
