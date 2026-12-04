import { paneTarget } from "@plugins/primitives/plugins/pane/web";
import { pluginViewPane } from "@plugins/plugin-meta/plugins/plugin-view/web";
import { PaneChip } from "@plugins/primitives/plugins/pane/plugins/pane-chip/web";

export function PluginChip({ pluginId }: { pluginId: string }) {
  return (
    <PaneChip
      mono
      tooltip={pluginId}
      target={paneTarget(pluginViewPane, { pluginId })}
    >
      {pluginId}
    </PaneChip>
  );
}
