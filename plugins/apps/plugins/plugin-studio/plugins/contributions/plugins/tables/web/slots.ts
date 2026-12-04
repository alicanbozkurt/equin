import { defineDetailSections } from "@plugins/primitives/plugins/detail-sections/web";

export const TableDetail = defineDetailSections<{
  tableName: string;
  pluginId: string;
}>({
  // The pane's body is on the pane part (`layout="flow"`), which owns the
  // inset around the stack of sections.
  inset: "none",
});
