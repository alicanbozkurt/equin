import { expect, test } from "bun:test";
import { MAIN_WORKTREE_NAME } from "@plugins/infra/plugins/namespace/core";
import {
  audienceOf,
  narrowedScopes,
  ungrantedNarrowScopes,
  verifyNarrowed,
} from "./checkout-access";

test("only main's exact name is main; a missing claim is not", () => {
  expect(audienceOf(MAIN_WORKTREE_NAME)).toEqual({ kind: "main" });
  expect(audienceOf(undefined)).toEqual({
    kind: "checkout",
    caller: undefined,
  });
  expect(audienceOf(`website.${MAIN_WORKTREE_NAME}`).kind).toBe("checkout");
});

const access = {
  kind: "read-only-scopes",
  readOnlyOf: { modify: "readonly", full: "readonly", write: null },
} as const;

test("requested scopes map to their read-only forms, de-duplicated", () => {
  expect(narrowedScopes(access, ["modify", "full"])).toEqual({
    kind: "narrowed",
    scopes: ["readonly"],
  });
});

test("a scope with no read-only form, or one the map does not name, is refused", () => {
  expect(narrowedScopes(access, ["modify", "write"]).kind).toBe("refused");
  expect(narrowedScopes(access, ["unknown"]).kind).toBe("refused");
});

test("a read-only scope is granted only when the grant holds it literally", () => {
  expect(ungrantedNarrowScopes(["readonly"], ["full"])).toEqual(["readonly"]);
  expect(ungrantedNarrowScopes(["readonly"], ["full", "readonly"])).toEqual([]);
});

test("a minted token is trusted only with exactly the narrowed scopes reported", () => {
  const minted = { accessToken: "t", expiresAt: 0 };
  expect(
    verifyNarrowed(["readonly"], { ...minted, scopes: ["readonly"] }).ok,
  ).toBe(true);
  expect(
    verifyNarrowed(["readonly"], { ...minted, scopes: ["readonly", "full"] })
      .ok,
  ).toBe(false);
  expect(verifyNarrowed(["readonly"], minted).ok).toBe(false);
});
