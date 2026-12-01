import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { Pane } from "@plugins/primitives/plugins/pane/web";
import { sortingCheckMessagePane, sortingCheckPane } from "./panes";

export default {
  description:
    "Mail sorting's hand check, browser half (developer only): the Sorting check pane at /mail/sorting-check — switch sorting on, draw a sample (the Inbox's newest 200 conversations read and sorted, about 150 messages picked: every one needing you, every one with a fact, up to 15 more per bundle), its progress, the sample as a DataView, and the numbers its answers give against the targets (needs you not hidden ≥ 95%, shown as needing you and does ≥ 85%, bundle right ≥ 90%, fact exactly right ≥ 95%; per bundle and per decider) — and one sampled message beside it (/mail/sorting-check/check/<id>): its sort pre-filled as the answer (bundle, needs you, fact right), the mail read below, Right or Save correction opening the next unchecked one.",
  contributions: [
    Pane.Register({ pane: sortingCheckPane }),
    Pane.Register({ pane: sortingCheckMessagePane }),
  ],
  slots: {
    "sorting-check": sortingCheckPane,
    "sorting-check-message": sortingCheckMessagePane,
  },
} satisfies PluginDefinition;
