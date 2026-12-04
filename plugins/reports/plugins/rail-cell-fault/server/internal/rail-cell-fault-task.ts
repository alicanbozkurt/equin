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
      : "writes text into a box holding a rail cell";
  const rawTitle = `${noisePrefix}[rail-cell-fault] ${data.element.element} ${what}`;
  const title =
    rawTitle.length > 120 ? `${rawTitle.slice(0, 117)}...` : rawTitle;
  const e = data.element;
  const lines = [
    `**An app sidebar's icon rail drew a glyph off its axis.** ${data.message} In the rail every glyph is a rail cell (ui-kit \`railCellProps\` / \`SidebarRailCell\`), centred by the rail itself: only cells are drawn, every box holding one stacks it, and no box in the rail has an inline inset (app.css, "THE ICON RAIL'S GEOMETRY"); this check (\`useRailAxisGuard\`) catches what the rail leaves expressible.`,
    "",
    `**Fault**`,
    `- **Cause:** \`${data.cause}\` — ${data.cause === "off-axis" ? `a rail cell's centre sits ${data.offPx?.toFixed(1) ?? "?"}px off the rail's axis` : "text is written straight into a box that holds a rail cell (a text node is no element, so the rail cannot hide it)"}`,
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
      ? 'Find the box on the way from the rail to the cell (the cell included) that places it itself: an absolute offset on one side, a transform or a translate, a grid template with more than one column. The rail keeps them, as windowed rows and tables place themselves that way; drop it in the rail or make the box span its holder. Never nudge the cell with a padding or a transform: the rail owns where it sits (app-shell CLAUDE.md, "The icon rail").'
      : "Wrap the text in an element of its own (a `Text`): the rail draws nothing that is no cell and holds none. If it is the glyph, make it a rail cell (`railCellProps` on the element that is its pill, `SidebarRailCell` around a glyph with none).",
  ];
  return { title, description: lines.join("\n") };
}
