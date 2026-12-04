import {
  isolatedExhibit,
  type Exhibit,
} from "@plugins/plugin-meta/plugins/exhibits/core";
import { Badge } from "@plugins/primitives/plugins/css/plugins/badge/web";
import { Cluster } from "@plugins/primitives/plugins/css/plugins/cluster/web";
import { Grid } from "@plugins/primitives/plugins/css/plugins/grid/web";
import { Pin } from "@plugins/primitives/plugins/css/plugins/pin/web";
import { Surface } from "@plugins/primitives/plugins/css/plugins/surface/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import {
  Button,
  Input,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { transient } from "@plugins/primitives/plugins/kept-state/core";
import { Part } from "../../web";
import {
  at,
  bottomAt,
  DIMS,
  Fills,
  NOOP,
  PaneStage,
  PanelStage,
  Probe,
} from "./kit";

// One exhibit per page recipe (research/2026-11-27-global-surface-parts.md,
// "Page archetypes are recipes, not components"): what a pane of that kind is
// built from, to copy. None states an inset. In the app each `Part.Pane` is
// the child of its `PaneChrome`; the stage here stands in for it.
//
// The record-list recipe (a `fill` pane holding a DataView) needs the live
// app, so it lives with a real one, the list of exhibits: `exhibits/recipe-record-list`.

const WIDTHS = [480, 900] as const;
const PANE_TEXT = 16;

// ── Detail: Pane `flow` + a Head + Sections (+ Facts) ─────────────────
const detail = isolatedExhibit({
  id: "surface-parts/recipe-detail",
  label: "Recipe · detail pane: flow + a Head + Sections + Facts",
  widths: WIDTHS,
  render: () => (
    <PaneStage height={520}>
      <Part.Pane
        layout="flow"
        toolbar={
          <>
            <Badge>Running</Badge>
            <Text variant="caption" tone="muted">
              Started 4 minutes ago
            </Text>
          </>
        }
        footer={<Button variant="outline">Stop the run</Button>}
      >
        {/* The page's heading, when the pane header's one line is not enough:
            a title line over a meta block. It scrolls with the body. */}
        <Part.Head
          title={<Fills id="head-title">Nightly build</Fills>}
          hint="#412"
          actions={<Button variant="ghost">Open logs</Button>}
          meta={
            <Cluster>
              <Badge>main</Badge>
              <Text variant="caption">Triggered by a push</Text>
            </Cluster>
          }
        />
        <Part.Callout
          tone="warning"
          icon={<span aria-hidden="true">!</span>}
          actions={<Button variant="ghost">Retry</Button>}
        >
          <Text variant="body">The last step took longer than usual.</Text>
        </Part.Callout>
        <Part.Section label={<Fills id="section-label">Summary</Fills>}>
          <Part.Facts
            data-geo="facts"
            ruled
            items={[
              { label: "Branch", value: <Text>main</Text> },
              { label: "Commit", value: <Text>af2cdb9</Text> },
              { label: "Duration", value: <Text>3 min 12 s</Text> },
            ]}
          />
        </Part.Section>
        <Part.Section label="Steps" count={3} collapsible="open">
          <Part.Timeline
            items={[
              {
                id: "checkout",
                title: "Check out",
                meta: "4 s",
                state: "done",
              },
              { id: "build", title: "Build", meta: "2 min", state: "done" },
              {
                id: "test",
                title: "Test",
                state: "active",
                body: <Text variant="caption">812 of 1 400 files</Text>,
              },
            ]}
          />
        </Part.Section>
        <Part.Section label="Files">
          <Part.Rows lead>
            <Part.Row hint="+12 −3" onSelect={NOOP}>
              <Fills id="row-text">web/index.ts</Fills>
            </Part.Row>
            <Part.Row hint="+1" onSelect={NOOP}>
              web/internal/parts.css
            </Part.Row>
          </Part.Rows>
          <Part.Disclosure label="Advanced" hint="2 settings">
            <Text variant="body">Shown on the row's label.</Text>
          </Part.Disclosure>
        </Part.Section>
        {/* Blocks that belong together, with no label: one tight step. */}
        <Part.Group>
          <Text variant="body">Runs are kept for thirty days.</Text>
          <Text variant="caption" tone="muted">
            Change it in Settings.
          </Text>
        </Part.Group>
      </Part.Pane>
    </PaneStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      // The head, a section's label and the Facts list are on `text`.
      at("head-title", PANE_TEXT),
      at("section-label", PANE_TEXT),
      at("facts", PANE_TEXT),
      { kind: "noClip" },
    ],
  },
});

// ── Canvas: Pane `fill` + the canvas; floating Panels ─────────────────
const canvas = isolatedExhibit({
  id: "surface-parts/recipe-canvas",
  label: "Recipe · canvas pane: fill + a floating Panel",
  widths: WIDTHS,
  render: () => (
    <PaneStage height={360}>
      <Part.Pane layout="fill">
        <div className="relative h-full bg-muted" data-geo="canvas">
          <Pin to="top-left" offset="md" className="w-[220px]">
            <Surface level="overlay">
              <Part.Panel
                header={<Text variant="label">Layers</Text>}
                footer={<Text variant="caption">2 of 5 shown</Text>}
              >
                <Part.Rows>
                  <Part.Row selected onSelect={NOOP}>
                    Restaurants
                  </Part.Row>
                  <Part.Row onSelect={NOOP}>Coffee</Part.Row>
                </Part.Rows>
              </Part.Panel>
            </Surface>
          </Pin>
        </div>
      </Part.Pane>
    </PaneStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      // The canvas fills the pane edge to edge, and its whole height.
      at("canvas", 0),
      { kind: "pinnedRight", slot: "canvas" },
      { kind: "topPack", after: "origin", slot: "canvas", gap: 0 },
      bottomAt("canvas", "stage-end"),
      { kind: "noClip" },
    ],
  },
});

// ── Floating card: Panel `skin="card"` + media ────────────────────────
// A record's detail card over a canvas (the Places place card): a hero edge
// to edge at the top of the scrolling body, content on the card's text edge,
// the main action in the footer.
const CARD_TEXT = 12;
const floatingCard = isolatedExhibit({
  id: "surface-parts/recipe-floating-card",
  label: "Recipe · floating detail card: Panel skin card + media",
  widths: [340],
  render: () => (
    <PanelStage height={320}>
      <Part.Panel
        skin="card"
        media={<div className="h-24 bg-muted" data-geo="media" />}
        footer={<Fills id="footer">Open</Fills>}
      >
        <Text variant="title">
          <Fills id="title">A place</Fills>
        </Text>
        <Part.Rule data-geo="rule" />
        <Part.Rows>
          <Part.Row data-geo="row" onSelect={NOOP}>
            A row
          </Part.Row>
        </Part.Rows>
      </Part.Panel>
    </PanelStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      // The media is on `edge` and directly under the panel's top: no block
      // padding above it.
      at("media", 0),
      { kind: "pinnedRight", slot: "media" },
      { kind: "topPack", after: "origin", slot: "media", gap: 0 },
      // The body starts one card pad under the media, on the card's text edge.
      { kind: "topPack", after: "media", slot: "title", gap: CARD_TEXT },
      at("title", CARD_TEXT),
      at("rule", 0),
      at("row", CARD_TEXT - 8),
      // The footer's content is on the same text edge.
      at("footer", CARD_TEXT),
      { kind: "noClip" },
    ],
  },
});

// ── Reading column: Pane `reading` ────────────────────────────────────
const reading = isolatedExhibit({
  id: "surface-parts/recipe-reading",
  label: "Recipe · reading pane: a centred column, edge still the pane's",
  widths: [480, 1100],
  render: () => (
    <PaneStage height={360}>
      <Part.Pane layout="reading">
        <Text variant="title">A page that is read</Text>
        <Text variant="body" as="p">
          <Fills id="prose">
            Text keeps to the reading measure however wide the pane is.
          </Fills>
        </Text>
        <Part.Rule data-geo="rule" />
        <Part.Full data-geo="full">
          <div className="h-16 bg-muted" />
        </Part.Full>
        <Part.Section label="See also">
          <Part.Rows>
            <Part.Row data-geo="row" onSelect={NOOP}>
              Another page
            </Part.Row>
          </Part.Rows>
        </Part.Section>
      </Part.Pane>
    </PaneStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      // Whatever the column's inset, a Rule and a Full reach the pane's edge.
      // (That the column is centred on the measure is the `region-pane-reading`
      // exhibit's: the kit lands on the rail the region computed, at 1100px.)
      at("rule", 0),
      at("full", 0),
      { kind: "pinnedRight", slot: "rule" },
      { kind: "pinnedRight", slot: "full" },
      // A row's fill is one row pad outside the column.
      at("row", -8, "prose-probe"),
      { kind: "noClip" },
    ],
  },
});

// ── Card grid / dashboard: Pane `flow` + a Grid of Cards ──────────────
const cardGrid = isolatedExhibit({
  id: "surface-parts/recipe-card-grid",
  label: "Recipe · card grid: flow + Grid of Cards",
  widths: WIDTHS,
  render: () => (
    <PaneStage height={420}>
      <Part.Pane layout="flow">
        <Part.Section label="Apps" count={3}>
          <Grid minCellWidth="200px" gap="md">
            <Part.Card
              data-geo="card"
              title="Places"
              actions={<Badge>New</Badge>}
              media={<div className="h-20 bg-muted" data-geo="card-media" />}
              footer={<Text variant="caption">Opened yesterday</Text>}
            >
              <Probe id="card-text" />
              <Text variant="body">Saved places on a map.</Text>
              <Part.Rule data-geo="card-rule" />
              <Part.Rows>
                <Part.Row data-geo="card-row" onSelect={NOOP}>
                  Open
                </Part.Row>
              </Part.Rows>
            </Part.Card>
            <Part.Card title="Tasks" collapsible="open">
              <Part.Facts
                items={[
                  { label: "Open", value: <Text>12</Text> },
                  { label: "Done", value: <Text>48</Text> },
                ]}
              />
            </Part.Card>
            <Part.Card
              title="Mail"
              hint="3 unread"
              meta={<Text variant="caption">Synced a minute ago</Text>}
            >
              <Part.State>Nothing new.</Part.State>
            </Part.Card>
            {/* No body: the card is its header alone. */}
            <Part.Card title="Archive" hint="12 apps" />
          </Grid>
        </Part.Section>
      </Part.Pane>
    </PaneStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      at("card", PANE_TEXT),
      // Inside the card: 1px border, then media and rule on the card's edge,
      // a row's fill 8px in, text 16px in (the card inset).
      at("card-media", PANE_TEXT + 1),
      at("card-rule", PANE_TEXT + 1),
      at("card-row", PANE_TEXT + 1 + 8),
      at("card-text", PANE_TEXT + 1 + 16),
      { kind: "noClip" },
    ],
  },
});

// ── Chat: Pane `reading` + a footer composer + an overlay ─────────────
//
// The footer is ONE bar holding a card over the composer: a block part takes
// a line of its bar. Bars keep to the reading column, so the composer stands
// under the transcript's text. Each prompt is a `Pinned` band; the jump
// button floats in the `overlay`.
const chat = isolatedExhibit({
  id: "surface-parts/recipe-chat",
  label: "Recipe · chat pane: reading + pinned prompts + a footer composer",
  widths: [480, 1100],
  render: () => (
    <PaneStage height={420}>
      <Part.Pane
        layout="reading"
        overlay={
          <Pin to="bottom" offset="md">
            <Button variant="outline">Jump to the end</Button>
          </Pin>
        }
        footer={
          <>
            <Part.Card title="2 agents running" hint="4 min" />
            <Input
              data-geo="composer"
              placeholder="Write a message…"
              keep={transient("an exhibit's composer")}
            />
            <Button>Send</Button>
          </>
        }
      >
        <Part.Pinned>
          <Text variant="label">Can you check the build?</Text>
        </Part.Pinned>
        <Text variant="body" as="p">
          <Fills id="prose">It passed four minutes ago.</Fills>
        </Text>
        <Part.Card title="Ran ./equin build" hint="3 min" maxHeight="sm">
          <Text variant="body">Output that scrolls inside its card.</Text>
        </Part.Card>
        <Part.State centred>No more messages.</Part.State>
      </Part.Pane>
    </PaneStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      // The composer starts where the transcript's text does, in a narrow
      // pane and in a wide one.
      at("composer", 0, "prose-probe"),
      { kind: "noClip" },
    ],
  },
});

// ── Detail of cards: Pane `wide` + a Head + a stack of Cards ──────────
//
// The detail pane built from slot contributions (a task, a run): each
// contribution is one Card. A card's body is `fill` for a table or a
// DataView, bounded for output, and a card in a card is a well.
const cards = isolatedExhibit({
  id: "surface-parts/recipe-detail-cards",
  label: "Recipe · detail of cards: wide + a Head + collapsible Cards",
  widths: WIDTHS,
  render: () => (
    <PaneStage height={640}>
      <Part.Pane layout="wide">
        <Part.Head
          title="Fix the search menu padding"
          actions={<Button variant="ghost">Launch</Button>}
          meta={
            <Cluster>
              <Badge>In progress</Badge>
              <Text variant="caption">Filed two days ago · main track</Text>
            </Cluster>
          }
        />
        <Part.Card title="Prompt" collapsible="open" data-geo="card">
          <Text variant="body">The menu's rows are 4px too far in.</Text>
        </Part.Card>
        <Part.Card
          title="Attempts"
          hint="2 of 3 ok"
          collapsible="open"
          layout="fill"
        >
          <div className="h-16 bg-muted" data-geo="table" />
        </Part.Card>
        <Part.Card title="Output" collapsible="open" maxHeight="sm">
          <Part.Card title="stderr">
            <Text variant="body">A well inside the card.</Text>
          </Part.Card>
          <Text variant="body">Longer output scrolls inside the card.</Text>
        </Part.Card>
        <Part.Card title="Archive" hint="1 file" />
      </Part.Pane>
    </PaneStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      at("card", PANE_TEXT),
      // A `fill` body: its child on the card's edge, inside the 1px border.
      at("table", PANE_TEXT + 1),
      { kind: "noClip" },
    ],
  },
});

// ── Form: Pane `flow` + Sections of controls and Options ──────────────
const form = isolatedExhibit({
  id: "surface-parts/recipe-form",
  label: "Recipe · form pane: flow + Sections, Options, a footer",
  widths: WIDTHS,
  render: () => (
    <PaneStage height={460}>
      <Part.Pane
        layout="flow"
        footer={
          <>
            <Button variant="ghost">Cancel</Button>
            <Button>Save</Button>
          </>
        }
      >
        <Part.Section label="Name">
          <Input
            data-geo="input"
            defaultValue="Nightly backup"
            keep={transient("an exhibit's field")}
          />
        </Part.Section>
        <Part.Section label="Schedule">
          <Part.Option
            data-geo="option"
            title="Every night"
            description="Runs at 02:00 in this machine's time zone."
            selected
            onSelect={NOOP}
          />
          <Part.Option
            title="Every week"
            description="Runs on Sunday night."
            trailing={<Badge>Recommended</Badge>}
            onSelect={NOOP}
          />
        </Part.Section>
        <Part.Strip data-geo="strip">
          <Badge>Documents</Badge>
          <Badge>Photos</Badge>
          <Badge>Music</Badge>
          <Badge>Databases</Badge>
          <Badge>Configuration</Badge>
          <Badge>Worktrees</Badge>
        </Part.Strip>
      </Part.Pane>
    </PaneStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      // A bare control and an Option's box are on `text`; a Strip on `edge`.
      at("input", PANE_TEXT),
      at("option", PANE_TEXT),
      at("strip", 0),
      { kind: "pinnedRight", slot: "strip" },
      { kind: "noClip" },
    ],
  },
});

export const recipeExhibits: Exhibit[] = [
  detail,
  canvas,
  floatingCard,
  reading,
  cardGrid,
  chat,
  cards,
  form,
];
