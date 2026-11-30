import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Part } from "@plugins/primitives/plugins/css/plugins/surface-parts/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { Loading } from "@plugins/primitives/plugins/loading/web";
import { ExhibitsList } from "../../web/components/exhibits-list";
import { PaneStage } from "./stage";

// Rail compatibility of surface parts (primitives/css/surface-parts), with the
// real components: an unmigrated DataView (this plugin's own list of
// exhibits, which knows nothing of parts) and a `Loading` skeleton in a new
// region, on both placements, beside the same pair in a bare pane body (what
// every DataView pane is today). `e2e/surface-parts-compat.ts` measures that
// a row's text starts at the same distance from its stage's edge in all four.

type View = "all" | "list";

function Pair({ view }: { view: View }) {
  return (
    <>
      <ExhibitsList selectedId={undefined} view={view} />
      <Loading variant="rows" count={1} label="Loading skeleton" />
    </>
  );
}

function Stages({ view, name }: { view: View; name: string }) {
  return (
    <Stack gap="lg">
      <Text variant="label">{name}: a bare pane body (today)</Text>
      <PaneStage name={`${name}-today`}>
        <Pair view={view} />
      </PaneStage>
      <Text variant="label">{name}: Part.Pane fill</Text>
      <PaneStage name={`${name}-fill`}>
        <Part.Pane layout="fill">
          <Pair view={view} />
        </Part.Pane>
      </PaneStage>
      <Text variant="label">{name}: Part.Pane flow, on text</Text>
      <PaneStage name={`${name}-text`}>
        <Part.Pane layout="flow">
          <Pair view={view} />
        </Part.Pane>
      </PaneStage>
      <Text variant="label">{name}: Part.Pane flow, in a Full (on edge)</Text>
      <PaneStage name={`${name}-edge`}>
        <Part.Pane layout="flow">
          <Part.Full>
            <Pair view={view} />
          </Part.Full>
        </Part.Pane>
      </PaneStage>
    </Stack>
  );
}

export default function InSurfaceParts() {
  return (
    <Stack gap="xl">
      <Stages view="list" name="list" />
      <Stages view="all" name="table" />
    </Stack>
  );
}
