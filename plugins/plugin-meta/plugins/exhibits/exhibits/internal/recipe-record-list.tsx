import { Part } from "@plugins/primitives/plugins/css/plugins/surface-parts/web";
import { ExhibitsList } from "../../web/components/exhibits-list";
import { PaneStage } from "./stage";

/**
 * Recipe · record list: a pane whose body is `fill` and holds one DataView
 * (here this plugin's own list of exhibits). The body pays no inset; the
 * DataView's bands pay the pane's edge, as in any pane today. In the app
 * `PaneChrome layout="fill"` renders this `Part.Pane`.
 */
export default function RecordListRecipe() {
  return (
    <PaneStage name="recipe">
      <Part.Pane layout="fill">
        <ExhibitsList selectedId={undefined} view="list" />
      </Part.Pane>
    </PaneStage>
  );
}
