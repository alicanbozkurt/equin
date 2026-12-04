import type { ReportRow } from "@plugins/reports/server";
import { RailCellFaultPayloadSchema } from "../../core";

// Notification re-arm window: the glyph is drawn off the axis on every visit
// to that sidebar, so the bell resurfaces it every 6h rather than collapsing
// forever onto the first sighting. Same policy as popover-anchor-lost.
export const RAIL_CELL_FAULT_NOTIF_COOLDOWN_MS = 6 * 60 * 60 * 1000;

export function renderRailCellFaultTask(row: ReportRow): {
  title: string;
  description: string;
} {
  // Validated by the schema at ingest, so this is a total parse; a failure is
  // a corrupted row and should surface loudly.
  const data = RailCellFaultPayloadSchema.parse(row.data);
  const noisePrefix = row.noise ? "[noise] " : "";
  const what =
    data.cause === "off-axis"
      ? "off the icon rail's axis"
      : "drawn in the icon rail outside a rail cell";
  const rawTitle = `${noisePrefix}[rail-cell-fault] ${data.element.element} ${what}`;
  const title =
    rawTitle.length > 120 ? `${rawTitle.slice(0, 117)}...` : rawTitle;
  const e = data.element;
  const lines = [
    `**An app sidebar's icon rail drew a glyph off its axis.** ${data.message} In the rail every glyph is a rail cell (ui-kit \`railCellProps\` / \`SidebarRailCell\`), centred by the rail itself, and no box in the rail has an inline inset (app.css, "THE ICON RAIL'S GEOMETRY"); this check (\`useRailAxisGuard\`) catches what CSS cannot forbid.`,
    "",
    `**Fault**`,
    `- **Cause:** \`${data.cause}\` — ${data.cause === "off-axis" ? `a rail cell's centre sits ${data.offPx?.toFixed(1) ?? "?"}px off the rail's axis` : "a glyph, image or text is drawn outside any rail cell"}`,
    `- **Element:** ${e.element}`,
    ...(e.path ? [`  - lineage: \`${e.path}\``] : []),
    ...(e.source ? [`  - source: \`${e.source}\``] : []),
    ...(e.owner ? [`  - owner: \`${e.owner}\``] : []),
    ...(e.selector ? [`  - selector: \`${e.selector}\``] : []),
    "",
    `**Report**`,
    `- **Source:** ${row.source}`,
    `- **Worktree:** ${row.worktree}`,
    `- **Fingerprint:** ${row.fingerprint}`,
    `- **Count:** ${row.count}`,
    `- **First seen:** ${row.firstSeenAt.toISOString()}`,
    `- **Last seen:** ${row.lastSeenAt.toISOString()}`,
    ...(row.url ? [`- **URL:** ${row.url}`] : []),
    ...(row.userAgent ? [`- **User-Agent:** ${row.userAgent}`] : []),
    "",
    `**How to fix**`,
    data.cause === "off-axis"
      ? 'Find what sits beside the cell on its line (a label, a count, an empty state not hidden in the rail: `rail:hidden`), or the wrapper that shrinks to it at the start of its line, or a second cell on the same line. Never nudge the cell with a padding or a transform: the rail owns where it sits (app-shell CLAUDE.md, "The icon rail").'
      : 'Make the element a rail cell (`railCellProps` on the element that is its pill, `SidebarRailCell` around a glyph with none), or hide it in the rail (`rail:hidden`; `rail="none"` on a `Row` / `TreeRowChrome` that is not a place to go).',
  ];
  return { title, description: lines.join("\n") };
}
