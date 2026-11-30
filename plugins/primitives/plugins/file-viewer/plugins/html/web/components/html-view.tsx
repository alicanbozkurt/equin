import { type FileRendererProps } from "@plugins/primitives/plugins/file-viewer/web";
import {
  contentTrust,
  locationName,
} from "@plugins/infra/plugins/paths/plugins/file-systems/core";
import {
  fileTextUnavailableMessage,
  useFileText,
} from "@plugins/infra/plugins/paths/plugins/file-systems/web";
import { Loading } from "@plugins/primitives/plugins/loading/web";
import { Placeholder } from "@plugins/primitives/plugins/css/plugins/placeholder/web";
import { PaneMessage } from "@plugins/primitives/plugins/pane/web";
import { InlineFrame } from "@plugins/primitives/plugins/embed/plugins/frame/web";
import { frameAllowances, isolateHtml } from "../internal/isolate";

/**
 * The page as a browser draws it: the file's markup in a sandboxed `srcdoc`
 * frame, an opaque origin under the preview CSP (`isolateHtml`), so it can
 * neither read nor reach the app. The user's own page runs its scripts; a
 * stranger's (`contentTrust`: a mail attachment) runs none and fetches
 * nothing.
 */
export function HtmlView({ file }: FileRendererProps) {
  const state = useFileText(file);

  if (state.kind === "loading") {
    return (
      <PaneMessage>
        <Loading />
      </PaneMessage>
    );
  }
  if (state.kind === "unavailable") {
    return (
      <PaneMessage>
        <Placeholder tone="error">
          {fileTextUnavailableMessage(state)}
        </Placeholder>
      </PaneMessage>
    );
  }
  if (state.kind === "error") {
    return (
      <PaneMessage>
        <Placeholder tone="error">
          {state.message || "Failed to load file."}
        </Placeholder>
      </PaneMessage>
    );
  }

  const trust = contentTrust(file);
  return (
    <InlineFrame
      title={locationName(file)}
      html={isolateHtml(state.content, trust)}
      scheme="light"
      allow={frameAllowances(trust)}
      className="block h-full w-full border-0 bg-white"
    />
  );
}
