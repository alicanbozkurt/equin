/**
 * The filed URL: every card carries the draft page's URL — there is no
 * toggle — and nothing when the draft is about no page.
 */
import { describe, expect, it } from "vitest";
import type { FetchEndpoint } from "@plugins/infra/plugins/endpoints/web";
import type { TaskChainSubmitBody } from "@plugins/tasks/core";
import { asPluginId } from "@plugins/framework/plugins/plugin-id/core";
import { submitChain } from "../internal/submit";

async function filedUrls(url: string | null): Promise<(string | undefined)[]> {
  let body: TaskChainSubmitBody | undefined;
  const fetchEndpoint = (async (_e: unknown, _p: unknown, init: unknown) => {
    body = (init as { body: TaskChainSubmitBody }).body;
    return { taskIds: ["task-1", "task-2"] };
  }) as unknown as FetchEndpoint;
  const card = (localId: string) => ({
    localId,
    text: `fix ${localId}`,
    options: {},
    linkedToPrev: true,
  });
  const outcome = await submitChain(fetchEndpoint, {
    cards: [card("a"), card("b")],
    target: { kind: "root" },
    filedFrom: asPluginId("tasks.task-draft-form"),
    relate: undefined,
    url,
    options: [],
  });
  expect(outcome.ok).toBe(true);
  return body!.cards.map((c) => c.url);
}

describe("submitChain's URL", () => {
  it("attaches the page's URL to every card", async () => {
    expect(await filedUrls("http://x/")).toEqual(["http://x/", "http://x/"]);
  });

  it("attaches nothing for a draft about no page", async () => {
    expect(await filedUrls(null)).toEqual([undefined, undefined]);
  });
});
