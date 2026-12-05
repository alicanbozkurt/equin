import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: [
      "plugins/analytics/plugins/dashboard/web/components/ranked-panel.tsx",
      "plugins/analytics/plugins/sessions/web/components/replay-player.tsx",
      "plugins/analytics/plugins/sessions/web/components/session-lane.tsx",
      "plugins/analytics/plugins/sessions/web/components/session-timeline.tsx",
      "plugins/analytics/plugins/sessions/web/components/sessions-section.tsx",
      "plugins/analytics/plugins/sessions/web/components/sessions-toolbar.tsx",
      "plugins/box-link/plugins/site-row/exhibits/internal/site-row-exhibit.tsx",
      "plugins/box-link/plugins/site-row/web/components/site-row.tsx",
      "plugins/deploy-history/web/components/activity-page.tsx",
      "plugins/deployments/web/components/site-banner.tsx",
      "plugins/deployments/web/components/site-card.tsx",
      "plugins/deployments/web/components/site-overview.tsx",
      "plugins/deployments/web/components/site-page.tsx",
      "plugins/deployments/web/components/sites-index.tsx",
      "plugins/health/web/components/verify-connection.tsx",
      "plugins/remote-deploy/web/components/site-parts.tsx",
      "plugins/servers/web/components/delete-server-dialog.tsx",
      "plugins/servers/web/components/server-create-form.tsx",
      "plugins/servers/web/components/server-header.tsx",
      "plugins/servers/web/components/server-page.tsx",
      "plugins/site-feeds/plugins/editor/web/components/feeds-page.tsx",
      "plugins/site-messages/plugins/mail-flow/exhibits/internal/email-row-exhibit.tsx",
      "plugins/ssh-setup/web/components/generate-key-step.tsx",
    ],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "Five panes are not on the pane part: the sites index, a site's page and Activity pad their body px-xl pb-2xl (24px) under a 1180px max width (they move onto the pane part's page layout once their visible change is approved: a DataView in them stands 16px further out), a server's page px-md (12px) around its section stacks, and the old deployment address forwards to the site page. Feeds is on the page layout; its file still states its page header's own inset (Inset y=lg): content inside the pane. The other files state insets inside a pane or a card (the replay player's bars and step list, session rows, banners, dialogs, the add-server form's buttons, key setup) or on an exhibit stage. The servers list and the replay pane are on the pane part; the rest of the app is linted.",
  },
] satisfies Exemptions;
