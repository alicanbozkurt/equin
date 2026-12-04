import { registerTokenFamily } from "@plugins/primitives/plugins/text-editor/plugins/token-extension/web";
import { GO_MARKER_RE, goMarkerWebNode } from "./marker-node";
import { goPickWebNode } from "./pick-node";
import { GO_PICK_RE } from "./parse-go";

// Side-effect: a `<go>` / `</go>` arriving in any TextEditor (the ✎ Go insert,
// a paste, a restored draft) becomes its marker node, and a picked line's
// `- [x] ` its ✓.
registerTokenFamily({
  id: "go-marker",
  node: goMarkerWebNode,
  pattern: GO_MARKER_RE,
  read: {
    kind: "markup",
    reason:
      "delimits a <go> region, drawn whole by active-data's go tag (GoBlock / GoInline for an agent, GoEcho for the user)",
  },
});
registerTokenFamily({
  id: "go-pick",
  node: goPickWebNode,
  pattern: GO_PICK_RE,
  read: {
    kind: "markup",
    reason: "a picked `- [x] ` item, drawn by the go region's own rows",
  },
});
