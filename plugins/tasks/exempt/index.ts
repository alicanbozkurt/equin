import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "surface-parts/no-spacing-in-feature",
    // The panes are `Part.Pane`s and the section cards `Part.Card`s: what is
    // listed is content inside them, which waits on the frozen content parts.
    paths: [
      "plugins/attempt-view/web/components/attempt-pane.tsx",
      "plugins/automations/web/components/prompt-section.tsx",
      "plugins/decisions/plugins/page-block/web/components/task-decisions-block.tsx",
      "plugins/decisions/web/components/submit-bar.tsx",
      "plugins/decisions/web/components/task-decisions-panel.tsx",
      "plugins/supervisor-roles/plugins/pane/web/components/events-section.tsx",
      "plugins/supervisor-roles/plugins/pane/web/components/role-detail.tsx",
      "plugins/supervisor-roles/plugins/pane/web/components/setting-row.tsx",
      "plugins/task-description/web/components/description-view.tsx",
      "plugins/task-draft-form/web/components/chain-connector.tsx",
      "plugins/task-draft-form/web/components/task-draft-form.tsx",
      "plugins/task-events/web/components/task-events.tsx",
      "plugins/task-preprompt/web/components/preprompt-pill.tsx",
      "plugins/task-triage/web/components/triage-card.tsx",
    ],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "Content inside Tasks' panes and cards that still states its own insets (padding or margin classes, rail-*, <Inset>). The surfaces themselves are parts; the rest of the app is linted.",
  },
  {
    rule: "surface-parts:no-spacing-in-feature-css",
    paths: ["plugins/supervisor-roles/plugins/spend/web/components/spend.css"],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "The spend breakdown's own stylesheet declares padding: content inside a pane, which the surfaces-only pilot left as written.",
  },
] satisfies Exemptions;
