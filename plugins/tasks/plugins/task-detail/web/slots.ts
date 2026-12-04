import { defineDetailSections } from "@plugins/primitives/plugins/detail-sections/web";

// `inset: "none"`: the pane's body is a `Part.Pane`, which owns the inset
// around the stack of sections.
export const TaskDetail = defineDetailSections<{ taskId: string }>({
  inset: "none",
});
