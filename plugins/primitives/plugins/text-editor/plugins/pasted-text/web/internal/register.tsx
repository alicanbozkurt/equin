import { registerTokenFamily } from "@plugins/primitives/plugins/text-editor/plugins/token-extension/web";
import { PASTED_TEXT_RE } from "../../core";
import { pastedTextWebNode } from "./pasted-text-node";
import { PastedTextBlock } from "../components/pasted-text-block";

// Side-effect: every text editor reads a `<pasted_content>` tag back as the
// block — after a reload, a draft restore, a copy between editors — and every
// read surface draws it as the same block, read-only. The tag holds newlines,
// so the family is scanned over the whole text.
registerTokenFamily({
  id: "pasted-text",
  node: pastedTextWebNode,
  pattern: PASTED_TEXT_RE,
  spansLines: true,
  read: {
    kind: "token",
    layout: "block",
    render: ({ body }) => <PastedTextBlock body={body} />,
  },
});
