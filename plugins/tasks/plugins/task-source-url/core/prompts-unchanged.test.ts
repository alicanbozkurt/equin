import { expect, test } from "bun:test";
import { fillPrompt } from "@plugins/config_v2/plugins/prompts/core";
import { sourcePagePromptsConfig } from "./prompts";

test("the source page section names the page, without claiming the request is about it", () => {
  const c = sourcePagePromptsConfig;
  expect<unknown>(
    fillPrompt(c, c.defaults, "sourcePage", {
      url: "http://equin.localhost/x",
    }),
  ).toBe(
    "The user was on http://equin.localhost/x when filing this task. The request may be about something else.",
  );
});
