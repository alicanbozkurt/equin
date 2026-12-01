import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";

export {
  ActionFormProvider,
  ActionFormShield,
  MenuItemForm,
  PanelRowsForm,
  useActionForm,
  useHoldShrink,
  type ActionForm,
  type ItemFormChannel,
  type ShrinkLadder,
  type YieldEagerness,
} from "./internal/action-form";

export default {
  description:
    "The form channel between a widget and the region that hosts it: useActionForm declares the smaller forms a widget can render ITSELF as (and how eagerly it yields room) and reads back the form the region assigned; ActionFormProvider is a region's per-item channel; MenuItemForm / PanelRowsForm are the static regions that draw actions as menu items or as labelled rows. A leaf (React only), so a primitive below action-presentation's row renderer — row-actions' touch fold — can ask its actions for their labelled form.",
  contributions: [],
} satisfies PluginDefinition;
