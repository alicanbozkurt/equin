import { expect, test } from "bun:test";
import type { AuthAccountState, AuthStateValue } from "@plugins/auth/core";
import { accountGaps, accountsHealth } from "./gaps";

const nameOf = (id: string) => (id === "google" ? "Google" : id);
const connected: AuthAccountState = {
  connected: true,
  kind: "oauth2",
  credentialsConfigured: true,
};
const ready = (providers: AuthStateValue["providers"]) => ({
  status: "ready" as const,
  data: { providers },
  refetch: () => Promise.resolve(),
});

test("an account whose grant lacks a worktree's read-only scope needs reconnecting, named", () => {
  const status = accountsHealth(
    ready({
      google: {
        ...connected,
        ungranted: {
          main: [],
          checkouts: ["https://www.googleapis.com/auth/gmail.readonly"],
        },
      },
    }),
    nameOf,
  );
  expect(status).toMatchObject({
    state: "attention",
    title: "Google needs reconnecting",
  });
  expect("summary" in status && status.summary).toContain("gmail.readonly");
});

test("a scope main asked for and lacks, and a refused refresh, are gaps too", () => {
  const gaps = accountGaps(
    {
      providers: {
        google: {
          ...connected,
          ungranted: { main: ["pubsub"], checkouts: [] },
        },
        notion: { ...connected, needsReconsent: true },
        maps: { ...connected, kind: "apikey" },
      },
    },
    nameOf,
  );
  expect(gaps.map((g) => g.providerId)).toEqual(["google", "notion"]);
});

test("every account granting what is asked is ok; no accounts store is absent", () => {
  expect(
    accountsHealth(
      ready({
        google: { ...connected, ungranted: { main: [], checkouts: [] } },
      }),
      nameOf,
    ).state,
  ).toBe("ok");
  expect(
    accountsHealth(
      { status: "unavailable", message: "no computer" } as never,
      nameOf,
    ),
  ).toEqual({ state: "absent" });
  expect(
    accountsHealth(
      { status: "loading", refetch: () => Promise.resolve() },
      nameOf,
    ),
  ).toEqual({ state: "unknown" });
});
