import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { Pane } from "@plugins/primitives/plugins/pane/web";
import { Settings } from "@plugins/apps/plugins/settings/plugins/shell/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { privilegedAccessPane } from "./panes";

export default {
  description:
    "Settings → Privileged access: main's write-gate watch list (phase 1, watch mode) — a live DataView of every owner-only write main would refuse once the gate enforces (route, caller, user agent, count, last seen, last path).",
  slots: { privilegedAccessPane },
  contributions: [
    Pane.Register({ pane: privilegedAccessPane }),
    Settings.Sidebar({
      id: "privileged-access",
      title: "Privileged access",
      icon: symbol("shield"),
      opens: { pane: privilegedAccessPane, params: {} },
    }),
  ],
} satisfies PluginDefinition;
