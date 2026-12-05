import { z } from "zod";

// What the collector knows of one element, read with ui-context's
// `collectMeta`: its description, its plugin lineage, the source line that
// rendered it and the component that owns it (the last two only when the
// source-location transform is active).
const ElementInfoSchema = z.object({
  // e.g. "span — Inbox".
  element: z.string(),
  // Composition lineage outer→inner — which plugin / slot / pane it is in.
  path: z.string().optional(),
  source: z.string().optional(),
  owner: z.string().optional(),
  // A short CSS path, for finding it in the DOM.
  selector: z.string().optional(),
});

// The rail-cell-fault report payload, stored in the generic `data` jsonb
// column and validated on ingest by the ReportKind. Mirrors `RailCellFault`
// (ui-kit), which carries the ELEMENT — the collector turns it into this
// description.
export const RailCellFaultPayloadSchema = z.object({
  // `off-axis`: a rail cell whose centre is off the rail's axis.
  // `outside-cell`: text written straight into a box holding a cell (the one
  // content outside a cell the rail still draws).
  // `no-cell`: a sidebar region declared `rail: "cells"` that draws something
  // but no cell, rule or known-empty list in the rail — so nothing of it.
  cause: z.enum(["off-axis", "outside-cell", "no-cell"]),
  element: ElementInfoSchema,
  // The region's title, for `no-cell`.
  region: z.string().optional(),
  // How far the cell's centre is off the axis (px); null for `outside-cell`.
  offPx: z.number().nullable(),
  message: z.string(),
});
export type RailCellFaultPayload = z.infer<typeof RailCellFaultPayloadSchema>;

// Fingerprint = sha256(cause, element source line else lineage else
// description, and the region's title for `no-cell`), first 16 hex. Which element and why is the defect; how many
// pixels off varies with the theme and is not part of it.
export async function railCellFaultFingerprint(
  data: RailCellFaultPayload,
): Promise<string> {
  return sha256Hex(
    [
      data.cause,
      data.element.source ?? data.element.path ?? data.element.element,
      // A region's first element is often drawn by a shared primitive (a
      // section), so its source line alone does not say which region.
      ...(data.region === undefined ? [] : [data.region]),
    ].join("\0"),
  ).then((h) => h.slice(0, 16));
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const buf = await crypto.subtle.digest("SHA-256", data);
  const bytes = new Uint8Array(buf);
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return out;
}
