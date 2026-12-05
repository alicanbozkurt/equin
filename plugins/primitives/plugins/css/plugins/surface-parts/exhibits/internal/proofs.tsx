import {
  isolatedExhibit,
  regionExhibit,
  type Exhibit,
} from "@plugins/plugin-meta/plugins/exhibits/core";
import { Badge } from "@plugins/primitives/plugins/css/plugins/badge/web";
import { Cluster } from "@plugins/primitives/plugins/css/plugins/cluster/web";
import { Grid } from "@plugins/primitives/plugins/css/plugins/grid/web";
import { Pin } from "@plugins/primitives/plugins/css/plugins/pin/web";
import { Scroll } from "@plugins/primitives/plugins/css/plugins/scroll/web";
import {
  Inset,
  Stack,
} from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Sticky } from "@plugins/primitives/plugins/css/plugins/sticky/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import {
  Button,
  Input,
  ScrollArea,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { transient } from "@plugins/primitives/plugins/kept-state/core";
import { VirtualRows } from "@plugins/primitives/plugins/virtual-rows/web";
import { Part } from "../../web";
import {
  at,
  below,
  bottomAt,
  DIMS,
  EndProbe,
  endsAt,
  Fills,
  NOOP,
  PaneStage,
  PanelStage,
  Probe,
  Reveal,
  Tall,
} from "./kit";

// The measured proofs of research/2026-11-27-global-surface-parts.md: each
// claim the design rests on, written the way it would be hit and held to
// numbers by `./equin check layout-geometry`.
//
// Distances are px from the surface's edge at the default density: a panel is
// 4 + 8 (`space-xs`, `padRowX`), a pane 0 + 16 (`documentPadX`), a card
// 4 + 8 (`padCard` 12 less the row pad).

const PANEL_WIDTHS = [262, 360] as const;
const PANE_WIDTHS = [360, 640] as const;

const PANEL_FILL = 4;
const PANEL_TEXT = 12;
const PANE_FILL = 0;
const PANE_TEXT = 16;
/** One bar: 2.25rem, its 1px hairline included. */
const BAR = 36;

const KEEP = transient("an exhibit's scroller");

// ── The rail's three traps, attempted with parts ──────────────────────
//
// css/rail/CLAUDE.md, "Three traps, one shape", each written the way it was
// hit:
//
// 1. Nested followers each pay. Three Sections deep, a State and a Row are
//    still on `text` / `fill`: a Section adds no inset.
// 2. A bleed under a box that pads without publishing overhangs it. An
//    `Inset` holds a Rule and a Row: they start at its content edge, because
//    the padding utility it wears resets the step-out distances.
// 3. A bleed inside a both-axis scroller buys sideways scroll. The panel's
//    body scrolls on both axes; a Full, a Rule and a Row reach their edges
//    and stop there.
const traps = isolatedExhibit({
  id: "surface-parts/traps",
  label: "The rail's three traps, attempted with parts",
  widths: PANEL_WIDTHS,
  render: () => (
    <PanelStage>
      <Part.Panel header={<Text variant="label">Three traps</Text>}>
        <Part.Section label="1 · nested three deep">
          <Part.Section label="Second">
            <Part.Section label={<Fills id="t1-label">Third</Fills>}>
              <Part.State>
                <Fills id="t1-state">Still on the text edge.</Fills>
              </Part.State>
              <Part.Row data-geo="t1-row" onSelect={NOOP}>
                <Fills id="t1-row-text">A row, three sections deep</Fills>
              </Part.Row>
            </Part.Section>
          </Part.Section>
        </Part.Section>

        <Part.Rule />
        <Part.Section label="2 · parts under a padder that is no part">
          <Inset pad="md">
            <Probe id="t2-padder" />
            <Part.Rule data-geo="t2-rule" />
            <Part.Row data-geo="t2-row" onSelect={NOOP}>
              Stays inside the padder
            </Part.Row>
            <EndProbe id="t2-padder-end" />
          </Inset>
        </Part.Section>

        <Part.Rule data-geo="t3-rule" />
        <Part.Section label="3 · edge to edge in a both-axis scroller">
          <Part.Full data-geo="t3-full">
            <Text variant="caption" tone="muted">
              A full-width block
            </Text>
          </Part.Full>
          <Part.Row data-geo="t3-row" onSelect={NOOP}>
            A row whose fill reaches the fill edge
          </Part.Row>
          <EndProbe id="t3-text-end" />
        </Part.Section>
      </Part.Panel>
    </PanelStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      // Trap 1: no inset accumulates with depth.
      at("t1-label", PANEL_TEXT),
      at("t1-state", PANEL_TEXT),
      at("t1-row-text", PANEL_TEXT),
      at("t1-row", PANEL_FILL),
      // Trap 2: nothing overhangs the box that pads it.
      at("t2-rule", 0, "t2-padder"),
      at("t2-row", 0, "t2-padder"),
      endsAt("t2-rule", "t2-padder-end"),
      endsAt("t2-row", "t2-padder-end"),
      // Trap 3: edge to edge, and not one pixel further.
      at("t3-rule", 0),
      at("t3-full", 0),
      at("t3-row", PANEL_FILL),
      // The row's fill ends one row pad past the text edge, where it began.
      {
        kind: "leftPack",
        after: "t3-row",
        slot: "t3-text-end",
        gap: PANEL_FILL - PANEL_TEXT,
      },
      { kind: "pinnedRight", slot: "t3-rule" },
      { kind: "pinnedRight", slot: "t3-full" },
      { kind: "noClip" },
    ],
  },
});

// ── What sits between a region and a part ─────────────────────────────
//
// The cases real feature code puts between a region and a part: a bare
// string, a `display: contents` wrapper (slot-render puts one around every
// contribution), a plain wrapper box (a `Stack`, a component's own root), and
// every kind of padder that is no part — `Inset`, a raw padding utility, a
// rail region of the old contract, a `rail-follow` band — and a cell that
// does not span the region (a row `Stack`, a `Grid`). Under each nothing
// leaves it, and a row's text stays level with the loose text beside it.
// (Each padder is measured against its own content edge; that an old
// follower pays nothing in a region is the `region-*` exhibits' claim.)
const wrappers = isolatedExhibit({
  id: "surface-parts/wrappers",
  label: "Wrappers and padders between a region and its parts",
  widths: PANEL_WIDTHS,
  render: () => (
    <PanelStage>
      <Part.Panel header="A bare string in the header">
        A bare string in the body
        <Part.Rule />
        <div className="contents">
          <Text variant="body">
            <Fills id="contents-text">Text in a contents wrapper</Fills>
          </Text>
          <Part.Row data-geo="contents-row" onSelect={NOOP}>
            <Fills id="contents-row-text">Row in a contents wrapper</Fills>
          </Part.Row>
        </div>
        <Part.Rule />
        <Stack gap="none">
          <Text variant="body">
            <Fills id="stack-text">Text in a plain wrapper</Fills>
          </Text>
          <Part.Row data-geo="stack-row" onSelect={NOOP}>
            <Fills id="stack-row-text">Row in a plain wrapper</Fills>
          </Part.Row>
        </Stack>
        <Part.Rule />
        <Inset pad="md">
          <Probe id="inset-origin" />
          <Text variant="body">
            <Fills id="inset-text">Text in an Inset</Fills>
          </Text>
          <Part.Row data-geo="inset-row" onSelect={NOOP}>
            <Fills id="inset-row-text">Row in an Inset</Fills>
          </Part.Row>
          <Part.Rule data-geo="inset-rule" />
        </Inset>
        <div className="pl-lg">
          <Probe id="pl-origin" />
          <Part.Row data-geo="pl-row" onSelect={NOOP}>
            Row under a start-only padding utility
          </Part.Row>
        </div>
        <div className="rail-md">
          <Probe id="rail-origin" />
          <Part.Row data-geo="rail-row" onSelect={NOOP}>
            Row in an old rail region
          </Part.Row>
        </div>
        <div className="rail-follow">
          <Probe id="follow-origin" />
          <Part.Row data-geo="follow-row" onSelect={NOOP}>
            Row in a follower band
          </Part.Row>
        </div>
        <Stack direction="row" gap="sm">
          <Text variant="body">Beside</Text>
          <div className="min-w-0 flex-1">
            <Probe id="cell-origin" />
            <Part.Row data-geo="cell-row" onSelect={NOOP}>
              Row in a row's cell
            </Part.Row>
            <Part.Rule data-geo="cell-rule" />
            <EndProbe id="cell-end" />
          </div>
        </Stack>
        <Grid minCellWidth="80px" gap="sm">
          <div>
            <Probe id="grid-origin" />
            <Part.Rule data-geo="grid-rule" />
            <EndProbe id="grid-end" />
          </div>
          <Text variant="body">Second cell</Text>
        </Grid>
      </Part.Panel>
    </PanelStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      // A `display: contents` wrapper: its children are the region's.
      at("contents-text", PANEL_TEXT),
      at("contents-row", PANEL_FILL),
      at("contents-row-text", PANEL_TEXT),
      // A plain wrapper box.
      at("stack-text", PANEL_TEXT),
      at("stack-row", PANEL_FILL),
      at("stack-row-text", PANEL_TEXT),
      // Padders that are no part: nothing leaves them.
      at("inset-text", 0, "inset-origin"),
      at("inset-row", 0, "inset-origin"),
      at("inset-row-text", 0, "inset-origin"),
      at("inset-rule", 0, "inset-origin"),
      at("pl-row", 0, "pl-origin"),
      at("rail-row", 0, "rail-origin"),
      at("follow-row", 0, "follow-origin"),
      // A cell that does not span the region: a part stays inside its cell.
      at("cell-row", 0, "cell-origin"),
      at("cell-rule", 0, "cell-origin"),
      endsAt("cell-row", "cell-end"),
      endsAt("cell-rule", "cell-end"),
      at("grid-rule", 0, "grid-origin"),
      endsAt("grid-rule", "grid-end"),
      { kind: "noClip" },
    ],
  },
});

// ── The `label` edge ──────────────────────────────────────────────────
//
// The fourth, row-local edge: in a Rows group whose rows keep a lead cell, a
// row's label starts one lead cell past `text`, with or without an icon. A
// Disclosure's body starts where its row's label does, and so does a
// Timeline item's content.
const labelEdge = isolatedExhibit({
  id: "surface-parts/label-edge",
  label: "The row-local label edge: lead cells, Disclosure, Timeline",
  widths: PANEL_WIDTHS,
  render: () => (
    <PanelStage>
      <Part.Panel header={<Text variant="label">Label edge</Text>}>
        <Part.Rows lead>
          <Part.Row
            icon={<span aria-hidden="true">•</span>}
            data-geo="lead-row"
            onSelect={NOOP}
          >
            <Fills id="lead-row-label">A row with an icon</Fills>
          </Part.Row>
          <Part.Row onSelect={NOOP}>
            <Fills id="lead-row-label-bare">A row with no icon</Fills>
          </Part.Row>
        </Part.Rows>
        <Part.Rule />
        <Part.Disclosure
          label={<Fills id="disclosure-label">Advanced</Fills>}
          initial="open"
          data-geo="disclosure"
        >
          <Text variant="body">
            <Fills id="disclosure-body">A body on the row's label</Fills>
          </Text>
          <Part.Rule data-geo="disclosure-rule" />
        </Part.Disclosure>
        <Part.Rule />
        <Part.Timeline
          items={[
            {
              id: "a",
              title: <Fills id="timeline-title">Checked out</Fills>,
              state: "done",
              body: (
                <Text variant="body">
                  <Fills id="timeline-body">Under its title</Fills>
                </Text>
              ),
            },
            { id: "b", title: "Built", state: "active" },
          ]}
        />
      </Part.Panel>
    </PanelStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      at("lead-row", PANEL_FILL),
      // One label edge for every row of the group.
      at("lead-row-label-bare", 0, "lead-row-label-probe"),
      // A Disclosure's body, and a rule inside it, start on its label.
      at("disclosure-body", 0, "disclosure-label-probe"),
      at("disclosure-rule", 0, "disclosure-label-probe"),
      // A Timeline item's body starts under its title.
      at("timeline-body", 0, "timeline-title-probe"),
      { kind: "noClip" },
    ],
  },
});

// ── A nested scroller that is not a region ────────────────────────────
//
// `Scroll` on one axis, `Scroll` on both, and a base-ui `ScrollArea` inside a
// region. Each resets the step-out distances, so a Row and a Rule inside
// start at the scroller's own content edge and end at its end edge: nothing
// is clipped at the start, and nothing buys sideways scroll at the end.
function ScrollerCase({ id }: { id: string }) {
  return (
    <>
      <Probe id={`${id}-start`} />
      <Part.Row data-geo={`${id}-row`} onSelect={NOOP}>
        A row in a scroller
      </Part.Row>
      <Part.Rule data-geo={`${id}-rule`} />
      <EndProbe id={`${id}-end`} />
      <Tall px={120} />
    </>
  );
}

function scrollerInvariants(id: string) {
  return [
    at(`${id}-row`, 0, `${id}-start`),
    at(`${id}-rule`, 0, `${id}-start`),
    endsAt(`${id}-row`, `${id}-end`),
    endsAt(`${id}-rule`, `${id}-end`),
  ];
}

const nestedScroller = isolatedExhibit({
  id: "surface-parts/nested-scroller",
  label: "Parts inside a nested scroller that is not a region",
  widths: PANEL_WIDTHS,
  render: () => (
    <PanelStage>
      <Part.Panel header={<Text variant="label">Nested scrollers</Text>}>
        <Scroll axis="y" keep={KEEP} className="h-16">
          <ScrollerCase id="scroll-y" />
        </Scroll>
        <Scroll axis="both" keep={KEEP} className="h-16">
          <ScrollerCase id="scroll-both" />
        </Scroll>
        <ScrollArea className="h-16">
          <ScrollerCase id="scroll-area" />
        </ScrollArea>
        <Probe id="text" />
      </Part.Panel>
    </PanelStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      ...scrollerInvariants("scroll-y"),
      ...scrollerInvariants("scroll-both"),
      ...scrollerInvariants("scroll-area"),
      // The scrollers themselves are ordinary content: on `text`.
      at("scroll-y-start", 0, "text"),
      at("scroll-both-start", 0, "text"),
      at("scroll-area-start", 0, "text"),
      { kind: "noClip" },
    ],
  },
});

// ── Wide content in a Full ────────────────────────────────────────────
//
// A Full holding content wider than the surface, in a panel (its body scrolls
// on both axes) and in a pane (its body scrolls on y and hides x). In both
// the Full's own box and the Rule after it still end on the surface's edge:
// the wide content overflows the Full, it does not widen it. In the panel
// that overflow scrolls the body sideways; in the pane it is cut (a wide
// table scrolls through `data-table`'s own sideways path instead).
const wideFull = isolatedExhibit({
  id: "surface-parts/wide-full",
  label: "Wide content in a Full: the surface's edges do not move",
  widths: PANEL_WIDTHS,
  render: () => (
    <Stack gap="md">
      <PanelStage height={140}>
        <Part.Panel header={<Text variant="label">Panel</Text>}>
          <Part.Full data-geo="panel-full">
            <div className="h-8 w-[600px] bg-muted" />
          </Part.Full>
          <Part.Rule data-geo="panel-rule" />
          <Part.Row data-geo="panel-row" onSelect={NOOP}>
            A row after the wide block
          </Part.Row>
        </Part.Panel>
      </PanelStage>
      <PaneStage height={140}>
        <Part.Pane layout="flow">
          <Part.Full data-geo="pane-full">
            <div className="h-8 w-[900px] bg-muted" />
          </Part.Full>
          <Part.Rule data-geo="pane-rule" />
        </Part.Pane>
      </PaneStage>
    </Stack>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      at("panel-full", 0),
      at("panel-rule", 0),
      at("panel-row", PANEL_FILL),
      { kind: "pinnedRight", slot: "panel-full" },
      { kind: "pinnedRight", slot: "panel-rule" },
      { kind: "pinnedRight", slot: "pane-full" },
      { kind: "pinnedRight", slot: "pane-rule" },
      { kind: "noClip" },
    ],
  },
});

// ── A classic (non-overlay) scrollbar ─────────────────────────────────
//
// The page draws its scrollbars here (`::-webkit-scrollbar`), which makes
// them classic: 12px that the scroller's content gives up. The body's gutter
// is stable and the bars reserve the same gutter, so a Rule in the body and
// the end of a bar's content stand on ONE edge, 12px in from the panel's.
// The second panel is short (nothing to scroll): its gutter is still there,
// so content does not jump when a list grows long enough to scroll.
const SCROLLBAR = 12;

function ClassicPanel({ id, tall }: { id: string; tall: boolean }) {
  return (
    <Part.Panel
      header={
        <>
          <Text variant="label">Classic scrollbar</Text>
          <EndProbe id={`${id}-header-end`} />
        </>
      }
      footer={
        <>
          <Text variant="caption">Footer</Text>
          <EndProbe id={`${id}-footer-end`} />
        </>
      }
    >
      <Part.Rule data-geo={`${id}-rule`} />
      <Part.Row data-geo={`${id}-row`} onSelect={NOOP}>
        A row
      </Part.Row>
      <EndProbe id={`${id}-text-end`} />
      {tall ? <Tall px={400} /> : null}
    </Part.Panel>
  );
}

function classicInvariants(id: string) {
  const text = PANEL_TEXT;
  return [
    // The body's edge is one scrollbar in from the panel's.
    {
      kind: "leftPack",
      after: `${id}-rule`,
      slot: `${id}-outer-end`,
      gap: SCROLLBAR,
    } as const,
    // The bars' content ends where the body's text does.
    at(`${id}-header-end`, 0, `${id}-text-end`),
    at(`${id}-footer-end`, 0, `${id}-text-end`),
    // …which is one text inset in from the body's edge.
    {
      kind: "leftPack",
      after: `${id}-text-end`,
      slot: `${id}-outer-end`,
      gap: SCROLLBAR + text,
    } as const,
    at(`${id}-rule`, 0, `${id}-outer-start`),
    at(`${id}-row`, PANEL_FILL, `${id}-outer-start`),
  ];
}

const classicScrollbar = isolatedExhibit({
  id: "surface-parts/classic-scrollbar",
  label: "A classic scrollbar: bars and body end on one edge",
  widths: PANEL_WIDTHS,
  render: () => (
    <Stack gap="md" className="surface-parts-classic-scrollbar">
      <style>{`.surface-parts-classic-scrollbar *::-webkit-scrollbar { width: ${SCROLLBAR}px; height: ${SCROLLBAR}px; background: var(--muted); }`}</style>
      {(["tall", "short"] as const).map((id) => (
        <div key={id}>
          <Stack direction="row" gap="none">
            <Probe id={`${id}-outer-start`} />
            <EndProbe id={`${id}-outer-end`} />
          </Stack>
          <div className="h-[160px] bg-popover text-popover-foreground">
            <ClassicPanel id={id} tall={id === "tall"} />
          </div>
        </div>
      ))}
    </Stack>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      ...classicInvariants("tall"),
      ...classicInvariants("short"),
      { kind: "noClip" },
    ],
  },
});

// ── Sticky children ───────────────────────────────────────────────────
//
// A pane with two toolbars and a footer, its body scrolled to its end. A plain
// `<Sticky>` child pins directly under the toolbars (the body is its own
// scroller, so there is no offset to compute) and stays on `text`. The band
// that masks edge to edge is `Part.Pinned`: its box on `edge`, its content on
// `text`, with no class from the caller.
const sticky = isolatedExhibit({
  id: "surface-parts/sticky",
  label: "Sticky children of a pane body, scrolled",
  widths: PANE_WIDTHS,
  render: () => (
    <PaneStage height={300}>
      <Part.Pane
        layout="flow"
        toolbar={[
          <Text variant="label">Toolbar</Text>,
          <Text variant="caption">Second toolbar</Text>,
        ]}
        footer={<Text variant="caption">Footer</Text>}
      >
        <Tall px={120} />
        <Sticky mask data-geo="sticky-text">
          <Text variant="label">Pinned, on text</Text>
        </Sticky>
        <Tall px={200} />
        <Part.Pinned data-geo="sticky-edge">
          <Text variant="label">
            <Fills id="sticky-edge-text">Pinned, edge to edge</Fills>
          </Text>
        </Part.Pinned>
        <Tall px={900} />
        <Reveal />
      </Part.Pane>
    </PaneStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      // Pinned under both toolbars, with the body scrolled to its end.
      below("sticky-edge", 2 * BAR),
      at("sticky-edge", PANE_FILL),
      at("sticky-edge-text", PANE_TEXT),
      { kind: "pinnedRight", slot: "sticky-edge" },
      { kind: "noClip" },
    ],
  },
});

// A sticky child earlier in the same body, measured before the later one
// covers it: scrolled to the end, it is pinned under the toolbar, on `text`.
const stickyText = isolatedExhibit({
  id: "surface-parts/sticky-text",
  label: "A sticky child on text, pinned under one toolbar",
  widths: PANE_WIDTHS,
  render: () => (
    <PaneStage height={300}>
      <Part.Pane layout="flow" toolbar={<Text variant="label">Toolbar</Text>}>
        <Tall px={120} />
        <Sticky mask data-geo="sticky-text">
          <Text variant="label">Pinned, on text</Text>
        </Sticky>
        <Tall px={900} />
        <Reveal />
      </Part.Pane>
    </PaneStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      below("sticky-text", BAR),
      at("sticky-text", PANE_TEXT),
      { kind: "noClip" },
    ],
  },
});

// ── Virtualized rows ──────────────────────────────────────────────────
//
// `VirtualRows` places each row in an absolutely positioned wrapper inside a
// sizer. The step-out distances inherit through both, so a windowed Row's
// fill still starts on `fill` and its text on `text` — at the top of the list
// and scrolled to its end, where every drawn row is one the window mounted
// later.
const ITEMS = Array.from({ length: 400 }, (_, i) => `Row ${i}`);

function virtualRows(id: string, scrolled: boolean): Exhibit {
  return isolatedExhibit({
    id,
    label: scrolled
      ? "Virtualized rows in a pane body, scrolled into the list"
      : "Virtualized rows in a pane body",
    widths: PANE_WIDTHS,
    render: () => (
      <PaneStage height={300}>
        <Part.Pane layout="flow">
          <VirtualRows items={ITEMS} estimateSize={28} getKey={(item) => item}>
            {(item, index) => (
              <Part.Row
                data-geo={index % 10 === 0 ? `row-${index}` : undefined}
                onSelect={NOOP}
              >
                {index % 10 === 0 ? (
                  <Fills id={`row-text-${index}`}>{item}</Fills>
                ) : (
                  item
                )}
              </Part.Row>
            )}
          </VirtualRows>
          {scrolled ? <Reveal /> : null}
        </Part.Pane>
      </PaneStage>
    ),
    geometry: {
      dims: DIMS,
      invariants: [
        // Whichever of the marked rows the window holds: each on fill / text.
        ...(scrolled ? [390] : [0, 10]).flatMap((index) => [
          at(`row-${index}`, PANE_FILL),
          at(`row-text-${index}`, PANE_TEXT),
          { kind: "pinnedRight", slot: `row-${index}` } as const,
        ]),
        { kind: "noClip" },
      ],
    },
  });
}

// ── Rail compatibility: the old contract's children in a new region ───
//
// Region exhibits: the harness supplies the children (its kit: a bare input,
// button and text, a `display: contents` wrapper, a `rail-follow` follower
// band and a `rail-bleed` row) and asserts every one's content on the rail
// the region published. So each new region is, in the old contract's terms, a
// paid region: an unmigrated child does what it does in a document pane today.
const regions: Exhibit[] = [
  regionExhibit({
    id: "surface-parts/region-pane-flow",
    label: "Pane flow body, as a rail region (harness kit)",
    widths: PANE_WIDTHS,
    render: (children) => (
      <PaneStage bare>
        <Part.Pane layout="flow">{children}</Part.Pane>
      </PaneStage>
    ),
  }),
  regionExhibit({
    id: "surface-parts/region-pane-reading",
    label: "Pane reading body, as a rail region (harness kit)",
    widths: [360, 1100],
    render: (children) => (
      <PaneStage bare>
        <Part.Pane layout="reading">{children}</Part.Pane>
      </PaneStage>
    ),
  }),
  regionExhibit({
    id: "surface-parts/region-panel",
    label: "Panel body, as a rail region (harness kit)",
    widths: PANEL_WIDTHS,
    render: (children) => (
      <PanelStage bare>
        <Part.Panel header={<Text variant="label">Panel</Text>}>
          {children}
        </Part.Panel>
      </PanelStage>
    ),
  }),
  regionExhibit({
    id: "surface-parts/region-card",
    label: "Card body, as a rail region (harness kit)",
    widths: PANEL_WIDTHS,
    render: (children) => <Part.Card title="Card">{children}</Part.Card>,
  }),
];

// The other placement: the old contract's children on `edge`, inside a Full
// and inside a `fill` pane body. A follower band (a DataView's rows, a
// `Loading` skeleton) still pays the surface's inset there, so its content is
// on `text`; a row that bleeds does not overhang; loose content is on `edge`.
function OldChildren({ id }: { id: string }) {
  return (
    <>
      <Probe id={`${id}-loose`} />
      <div className="rail-follow">
        <Probe id={`${id}-follower`} />
        <div className="rail-bleed" data-geo={`${id}-bleed-in-follower`}>
          <Probe id={`${id}-bleed-in-follower-text`} />
        </div>
      </div>
      <div className="rail-bleed" data-geo={`${id}-bleed`}>
        bleeds by nothing
      </div>
    </>
  );
}

function oldChildrenInvariants(id: string, text: number) {
  return [
    at(`${id}-loose`, 0),
    at(`${id}-follower`, text),
    // As in a pane today: no rail is published, so a bleed cancels nothing.
    at(`${id}-bleed-in-follower`, text),
    at(`${id}-bleed-in-follower-text`, text),
    at(`${id}-bleed`, 0),
  ];
}

const railOnEdge = isolatedExhibit({
  id: "surface-parts/rail-on-edge",
  label: "Old rail children on edge: in a Full, and in a fill pane body",
  widths: PANE_WIDTHS,
  render: () => (
    <div>
      <Probe id="origin" />
      <div className="[--pane-inset:var(--document-pad-x)]">
        <div className="h-[120px]">
          <Part.Pane layout="flow">
            <Part.Full data-geo="full">
              <OldChildren id="full" />
            </Part.Full>
            <Inset pad="md">
              <Probe id="padder" />
              <Part.Full>
                <div className="rail-follow">
                  <Probe id="padded-full-follower" />
                </div>
              </Part.Full>
            </Inset>
          </Part.Pane>
        </div>
        <div className="h-[120px]">
          <Part.Pane layout="fill">
            <div>
              <OldChildren id="fill" />
              <Part.Full data-geo="fill-full">
                <div className="rail-follow">
                  <Probe id="fill-full-follower" />
                </div>
              </Part.Full>
            </div>
          </Part.Pane>
        </div>
      </div>
      <Part.Card title="Card">
        <Probe id="card-text" />
        <Part.Full data-geo="card-full">
          <div className="rail-follow">
            <Probe id="card-full-follower" />
          </div>
        </Part.Full>
      </Part.Card>
    </div>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      at("full", 0),
      { kind: "pinnedRight", slot: "full" },
      ...oldChildrenInvariants("full", PANE_TEXT),
      ...oldChildrenInvariants("fill", PANE_TEXT),
      // A Full under a padder stepped out of nothing, so it owes nothing more.
      at("padded-full-follower", 0, "padder"),
      // A Full in a `fill` body keeps the pane's inset for its followers.
      at("fill-full", 0),
      at("fill-full-follower", PANE_TEXT),
      // A Full in a card: its follower is back on the card's text edge.
      at("card-full-follower", 0, "card-text"),
      { kind: "noClip" },
    ],
  },
});

// ── The 2026-11-30 revision ───────────────────────────────────────────
//
// The cuts the twenty real panes rejected, held to numbers: a head with a
// second line (in a body, as a bar, on a card); bars that wrap, hold blocks
// and keep to a reading pane's column; a band pinned inside a bounded card;
// a card's body layouts and nesting; the two rhythm steps; the overlay layer.

// A card's text edge: its border, then the card inset (`partCardPadX`, 16).
const CARD_PAD = 16;
const CARD_TEXT = PANE_TEXT + 1 + CARD_PAD;
// A card's head: an `sm` control (28) under the head's block padding (8 + 8).
const CARD_HEAD = 44;

// A head is a title line over a `meta` block, both on `text`: scrolling in
// the body, fixed as a toolbar bar (a bar of several lines), and as a card's
// header.
const head = isolatedExhibit({
  id: "surface-parts/head",
  label: "A head with a second line: in a body, as a bar, on a card",
  widths: PANE_WIDTHS,
  render: () => (
    <PaneStage height={420}>
      <Part.Pane
        layout="flow"
        toolbar={
          <Part.Head
            title={<Fills id="bar-title">$ ./equin build</Fills>}
            meta={<Fills id="bar-meta">Started 4 minutes ago</Fills>}
          />
        }
      >
        <Part.Head
          icon={<div className="size-10 rounded-md bg-muted" data-geo="lead" />}
          title={<Fills id="head-title">surface-parts</Fills>}
          hint="18 parts"
          actions={<Button variant="ghost">Open</Button>}
          meta={
            <>
              <Cluster>
                <Badge>primitives</Badge>
                <Badge>css</Badge>
              </Cluster>
              <Fills id="head-meta">
                The closed list of surfaces and content parts.
              </Fills>
            </>
          }
        />
        <Part.Card
          title={<Fills id="card-title">Model call</Fills>}
          hint="2 of 2 ok"
          meta={<Fills id="card-meta">claude · 4 s · 1 200 tokens</Fills>}
        >
          <Probe id="card-text" />
          <Text variant="body">The card's body.</Text>
        </Part.Card>
      </Part.Pane>
    </PaneStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      at("bar-title", PANE_TEXT),
      at("bar-meta", PANE_TEXT),
      // The meta block is one tight step under the title line.
      below("bar-meta", 4, "bar-title"),
      // The lead (a 40px tile) is on `text`; the title and every meta line
      // start on one edge beside it, 12px past the tile.
      at("lead", PANE_TEXT),
      at("head-title", PANE_TEXT + 40 + 12),
      at("head-meta", PANE_TEXT + 40 + 12),
      at("card-title", CARD_TEXT),
      at("card-meta", CARD_TEXT),
      at("card-text", CARD_TEXT),
      { kind: "noClip" },
    ],
  },
});

// Bars. Loose content wraps onto a second line when the bar is too narrow
// (asserted only as "nothing is cut": the wrap itself is seen in the
// screenshot); a block part in a bar takes a whole line (a card over a
// composer); in a reading pane a bar's content keeps to the column the body's
// text keeps to.
const bars = isolatedExhibit({
  id: "surface-parts/bars",
  label: "Bars: wrapping, holding blocks, on the reading column",
  widths: [360, 1100],
  render: () => (
    <PaneStage height={420}>
      <Part.Pane
        layout="reading"
        toolbar={
          <>
            <Badge>Workspace</Badge>
            <Badge>Global</Badge>
            <Badge>This machine</Badge>
            <Badge>Defaults</Badge>
            <Badge>Overrides</Badge>
            <Badge>Conflicts</Badge>
            <Badge>History</Badge>
          </>
        }
        footer={
          <>
            <Part.Card data-geo="footer-card">
              <Fills id="footer-card-text">2 agents running</Fills>
            </Part.Card>
            <Input
              data-geo="footer-input"
              placeholder="Write a message…"
              keep={transient("an exhibit's composer")}
            />
            <Button>Send</Button>
          </>
        }
      >
        <Text variant="body" as="p">
          <Fills id="prose">The body's text column.</Fills>
        </Text>
      </Part.Pane>
    </PaneStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      // The footer's blocks start where the body's text does, at both widths
      // (16px in a narrow pane, the centred column in a wide one).
      at("footer-card", 0, "prose-probe"),
      at("footer-input", 0, "prose-probe"),
      at("footer-card-text", 1 + CARD_PAD, "prose-probe"),
      // The card takes a line of the bar; the composer is on the next.
      below("footer-input", 4, "footer-card"),
      { kind: "noClip" },
    ],
  },
});

// A card's body. `fill`: one child edge to edge, a follower band inside it
// on the card's text edge. `maxHeight`: the body scrolls inside the card, so
// the card's height is its bars plus the bound; a `Pinned` band in it spans
// the card with its text on `text` (x only: that it stays pinned is seen in
// the screenshot, not asserted). A card in a card is a well, one card inset
// further in.
const cardBody = isolatedExhibit({
  id: "surface-parts/card-body",
  label: "A card's body: fill, bounded with a pinned band, nested",
  widths: PANE_WIDTHS,
  render: () => (
    <PaneStage height={900}>
      <Part.Pane layout="flow">
        <Part.Card title="Events" layout="fill">
          <div data-geo="fill-child">
            <div className="rail-follow">
              <Probe id="fill-follower" />
            </div>
          </div>
        </Part.Card>
        <Probe id="before-bounded" />
        <Part.Card title="Output" maxHeight="sm" data-geo="bounded">
          <Tall px={80} />
          <Part.Pinned data-geo="card-pinned">
            <Text variant="label">
              <Fills id="card-pinned-text">Pinned in the card</Fills>
            </Text>
          </Part.Pinned>
          <Tall px={600} />
          <Reveal />
        </Part.Card>
        <Probe id="after-bounded" />
        <Part.Card title="Run">
          <Part.Card data-geo="well" title="Caveats">
            <Probe id="well-text" />
            <Text variant="body">A card in a card is a well.</Text>
          </Part.Card>
        </Part.Card>
        <Part.Card data-geo="bare" title="Archive" hint="1 file" />
      </Part.Pane>
    </PaneStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      at("fill-child", PANE_TEXT + 1),
      at("fill-follower", CARD_TEXT),
      // 12 (the body's step) + 1 + 44 (the head) + 192 (the bound) + 1 + 12:
      // the card is no taller than its head and its bound.
      {
        kind: "topPack",
        after: "before-bounded",
        slot: "after-bounded",
        gap: 12 + 1 + CARD_HEAD + 192 + 1 + 12,
      },
      // The band masks from the card's edge to its edge, its text on `text`.
      at("card-pinned", PANE_TEXT + 1),
      at("card-pinned-text", CARD_TEXT),
      at("well", CARD_TEXT),
      at("well-text", CARD_TEXT + 1 + CARD_PAD),
      at("bare", PANE_TEXT),
      { kind: "noClip" },
    ],
  },
});

// Rhythm. A surface has two steps and no part states another: the blocks of
// a body keep the wide one (a pane 12, a card 8), the blocks of a Section or
// a Group the tight one (4).
const rhythm = isolatedExhibit({
  id: "surface-parts/rhythm",
  label: "Rhythm: a body's step, a group's step",
  widths: PANE_WIDTHS,
  render: () => (
    <PaneStage height={420}>
      <Part.Pane layout="flow">
        <Part.Section label="First" data-geo="section-1">
          <div className="h-4 bg-muted" data-geo="item-1" />
          <div className="h-4 bg-muted" data-geo="item-2" />
        </Part.Section>
        <Part.Section label="Second" data-geo="section-2">
          <Text variant="body">A second section.</Text>
        </Part.Section>
        <Part.Group data-geo="group">
          <div className="h-4 bg-muted" data-geo="group-1" />
          <div className="h-4 bg-muted" data-geo="group-2" />
        </Part.Group>
        <Part.Card>
          <div className="h-4 bg-muted" data-geo="card-1" />
          <div className="h-4 bg-muted" data-geo="card-2" />
        </Part.Card>
      </Part.Pane>
    </PaneStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      below("section-2", 12, "section-1"),
      below("group", 12, "section-2"),
      below("item-2", 4, "item-1"),
      below("group-2", 4, "group-1"),
      below("card-2", 8, "card-1"),
      { kind: "noClip" },
    ],
  },
});

// The wide layout: a centred column at the wide measure (56rem = 896px), the
// `edge` still the pane's; and a State in a `fill` body, which stands on
// `text` though the body pays no inset.
const wide = isolatedExhibit({
  id: "surface-parts/wide",
  label: "Pane wide: a centred column at the wide measure",
  widths: [1100],
  render: () => (
    <PaneStage height={200}>
      <Part.Pane layout="wide">
        <Text variant="body" as="p">
          <Fills id="wide-text">A dashboard keeps to the wide column.</Fills>
        </Text>
        <Part.Rule data-geo="wide-rule" />
      </Part.Pane>
    </PaneStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      at("wide-text", (1100 - 896) / 2),
      at("wide-rule", 0),
      { kind: "pinnedRight", slot: "wide-rule" },
      { kind: "noClip" },
    ],
  },
});

// The page layout: one centred column whose BOX is at most the theme's page
// max width (default 1180px), on the theme's page inset (24px) on every side;
// the `edge` still the pane's. In a pane narrower than the cap only the inset
// is left. A bar keeps to the column.
function pageExhibit(id: string, width: number, textAt: number) {
  return isolatedExhibit({
    id,
    label: `Pane page: a centred column under the theme's max width (${width}px pane)`,
    widths: [width],
    render: () => (
      <PaneStage height={220}>
        <Part.Pane
          layout="page"
          toolbar={<Fills id="page-bar">A bar keeps to the column.</Fills>}
        >
          <Text variant="body" as="p">
            <Fills id="page-text">A page keeps to its column.</Fills>
          </Text>
          <Part.Rule data-geo="page-rule" />
        </Part.Pane>
      </PaneStage>
    ),
    geometry: {
      dims: DIMS,
      invariants: [
        at("page-text", textAt),
        at("page-bar", textAt),
        // The bar, then the theme's block inset (24px) above the first block.
        below("page-text", BAR + 24),
        at("page-rule", 0),
        { kind: "pinnedRight", slot: "page-rule" },
        { kind: "noClip" },
      ],
    },
  });
}
const page = pageExhibit("surface-parts/page", 1400, (1400 - 1180) / 2 + 24);
const pageNarrow = pageExhibit("surface-parts/page-narrow", 900, 24);

// Centred, the state is as tall as the `fill` body, so it centres in it.
const stateCentredInFill = isolatedExhibit({
  id: "surface-parts/state-centred-in-fill",
  label: "A centred State fills a fill body",
  widths: PANE_WIDTHS,
  render: () => (
    <PaneStage height={160}>
      <Part.Pane layout="fill">
        <Part.State centred data-geo="state">
          Nothing to show yet.
        </Part.State>
      </Part.Pane>
    </PaneStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      below("state", 0),
      bottomAt("state", "stage-end"),
      { kind: "noClip" },
    ],
  },
});

const stateInFill = isolatedExhibit({
  id: "surface-parts/state-in-fill",
  label: "A State in a fill body stands on text",
  widths: PANE_WIDTHS,
  render: () => (
    <PaneStage height={160}>
      <Part.Pane layout="fill">
        <Part.State data-geo="state">
          <Fills id="state-text">Nothing to show yet.</Fills>
        </Part.State>
      </Part.Pane>
    </PaneStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      at("state", 0),
      at("state-text", PANE_TEXT),
      { kind: "noClip" },
    ],
  },
});

// A stand-in: a state in place of a `flow` pane's content is in a `fill` body
// (its box on the pane's edge), so the pane states its layout once.
const standIn = isolatedExhibit({
  id: "surface-parts/stand-in",
  label: "A stand-in in a flow pane gets a fill body",
  widths: PANE_WIDTHS,
  render: () => (
    <PaneStage height={160}>
      <Part.Pane layout="flow">
        <Part.StandIn>
          <Fills id="stand-in">Nothing to show yet.</Fills>
        </Part.StandIn>
      </Part.Pane>
    </PaneStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [at("stand-in", 0), { kind: "noClip" }],
  },
});

// The same in a `reading` pane, whose region rule has the same weight: the
// stand-in's comes later and wins, so the state is not in the column.
const standInReading = isolatedExhibit({
  id: "surface-parts/stand-in-reading",
  label: "A stand-in in a reading pane gets a fill body",
  widths: PANE_WIDTHS,
  render: () => (
    <PaneStage height={160}>
      <Part.Pane layout="reading">
        <Part.StandIn>
          <Fills id="stand-in">Nothing to show yet.</Fills>
        </Part.StandIn>
      </Part.Pane>
    </PaneStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [at("stand-in", 0), { kind: "noClip" }],
  },
});

// The overlay layer: chrome pinned over the body stays between the bars
// while the body scrolls under it.
const overlay = isolatedExhibit({
  id: "surface-parts/overlay",
  label: "A pane's overlay: pinned over the body, above the footer",
  widths: PANE_WIDTHS,
  render: () => (
    <PaneStage height={300}>
      <Part.Pane
        layout="flow"
        footer={<Text variant="caption">Footer</Text>}
        overlay={
          <Pin to="bottom-right" offset="md" data-geo="jump">
            <Button variant="outline">Jump to the end</Button>
          </Pin>
        }
      >
        <Tall px={900} />
        <Reveal />
      </Part.Pane>
    </PaneStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      // 12px above the footer bar (36px), with the body scrolled to its end.
      { kind: "topPack", after: "jump", slot: "stage-end", gap: 12 + BAR },
      { kind: "noClip" },
    ],
  },
});

export const proofExhibits: Exhibit[] = [
  traps,
  wrappers,
  labelEdge,
  nestedScroller,
  wideFull,
  classicScrollbar,
  sticky,
  stickyText,
  virtualRows("surface-parts/virtual-rows", false),
  virtualRows("surface-parts/virtual-rows-scrolled", true),
  ...regions,
  railOnEdge,
  head,
  bars,
  cardBody,
  rhythm,
  wide,
  page,
  pageNarrow,
  stateInFill,
  stateCentredInFill,
  standIn,
  standInReading,
  overlay,
];
