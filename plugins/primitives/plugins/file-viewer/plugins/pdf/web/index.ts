import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { FileViewer } from "@plugins/primitives/plugins/file-viewer/web";
import { PdfView } from "./components/pdf-view";
import { supportsPdf } from "./internal/supports";

export default {
  description:
    "PDF preview for .pdf files in any file system, in the browser's own PDF viewer (pages, zoom, search, print).",
  contributions: [
    FileViewer.Renderer({
      id: "pdf",
      label: "PDF",
      supports: ({ file }) => supportsPdf(file),
      component: PdfView,
    }),
  ],
} satisfies PluginDefinition;
