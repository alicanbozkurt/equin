import {
  isolatedExhibit,
  type Exhibit,
} from "@plugins/plugin-meta/plugins/exhibits/core";
import { Badge } from "@plugins/primitives/plugins/css/plugins/badge/web";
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
import { at, bottomAt, DIMS, Fills, NOOP, PaneStage, Probe } from "./kit";

// One exhibit per page recipe (research/2026-11-27-global-surface-parts.md,
// "Page archetypes are recipes, not components"): what a pane of that kind is
// built from, to copy. None states an inset. In the app each `Part.Pane` is
// the child of its `PaneChrome`; the stage here stands in for it.
//
// The record-list recipe (a `fill` pane holding a DataView) needs the live
// app, so it lives with a real one, the list of exhibits: `exhibits/recipe-record-list`.

const WIDTHS = [480, 900] as const;
const PANE_TEXT = 16;

// ── Detail: Pane `flow` + Sections (+ Facts) ──────────────────────────
const detail = isolatedExhibit({
  id: "surface-parts/recipe-detail",
  label: "Recipe · detail pane: flow + Sections + Facts",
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
        <Part.Callout
          tone="warning"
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
      </Part.Pane>
    </PaneStage>
  ),
  geometry: {
    dims: DIMS,
    invariants: [
      // A section's label and the Facts list are on `text`.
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
            <Part.Card title="Mail">
              <Part.State>Nothing new.</Part.State>
            </Part.Card>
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
      // a row's fill 4px in, text 12px in.
      at("card-media", PANE_TEXT + 1),
      at("card-rule", PANE_TEXT + 1),
      at("card-row", PANE_TEXT + 1 + 4),
      at("card-text", PANE_TEXT + 1 + 12),
      { kind: "noClip" },
    ],
  },
});

// ── Chat: Pane `reading` + a footer composer ──────────────────────────
const chat = isolatedExhibit({
  id: "surface-parts/recipe-chat",
  label: "Recipe · chat pane: reading + a footer composer",
  widths: WIDTHS,
  render: () => (
    <PaneStage height={360}>
      <Part.Pane
        layout="reading"
        footer={[
          <Text variant="caption" tone="muted">
            2 files attached
          </Text>,
          <>
            <Input
              placeholder="Write a message…"
              keep={transient("an exhibit's composer")}
            />
            <Button>Send</Button>
          </>,
        ]}
      >
        <Part.Card>
          <Text variant="body">Can you check the build?</Text>
        </Part.Card>
        <Text variant="body" as="p">
          It passed four minutes ago.
        </Text>
        <Part.State centred>No more messages.</Part.State>
      </Part.Pane>
    </PaneStage>
  ),
  geometry: { dims: DIMS, invariants: [{ kind: "noClip" }] },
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
  reading,
  cardGrid,
  chat,
  form,
];
