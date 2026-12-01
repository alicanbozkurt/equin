import { defineConfig } from "@plugins/config_v2/core";
import { promptField } from "@plugins/config_v2/plugins/prompts/core";

/** What a task's agents are told about the page the task was filed from
 * (the `source-page` system-prompt section), edited in Settings → Config. */
export const sourcePagePromptsConfig = defineConfig({
  name: "agent-instructions",
  fields: {
    sourcePage: promptField({
      label: "Source page",
      description:
        "Told to a task's agents about the page the task was filed from.",
      default:
        "The user was on {{url}} when filing this task. The request may be about something else.",
      rows: 2,
      variables: [{ name: "url", description: "the page's URL" }],
    }),
  },
});
