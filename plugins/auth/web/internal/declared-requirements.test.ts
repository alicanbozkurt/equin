import { expect, test } from "bun:test";
import type { AuthScopeRequirement } from "../slots";
import { declaredRequirements } from "./declared-requirements";

const always: AuthScopeRequirement = {
  providerId: "google",
  scopes: ["a"],
  reason: "Always",
};
const gated: AuthScopeRequirement = {
  providerId: "google",
  scopes: ["b"],
  reason: "Gated",
  useEnabled: () => ({
    status: "ready",
    data: true,
    refetch: () => Promise.resolve(),
  }),
};

test("an ungated requirement is on with no probe", () => {
  expect(declaredRequirements([always], [])).toEqual({
    state: "known",
    requirements: [always],
  });
});

test("a gated requirement is pending until its probe answers, never an empty list", () => {
  expect(declaredRequirements([always, gated], [])).toEqual({
    state: "pending",
  });
  expect(
    declaredRequirements(
      [always, gated],
      [{ requirement: gated, enabled: { state: "pending" } }],
    ),
  ).toEqual({ state: "pending" });
  expect(
    declaredRequirements(
      [always, gated],
      [{ requirement: gated, enabled: false }],
    ),
  ).toEqual({ state: "known", requirements: [always] });
  expect(
    declaredRequirements(
      [always, gated],
      [{ requirement: gated, enabled: true }],
    ),
  ).toEqual({ state: "known", requirements: [always, gated] });
});

test("a failed read is an error naming the requirement, even beside one still pending", () => {
  const other: AuthScopeRequirement = { ...gated, reason: "Other" };
  expect(
    declaredRequirements(
      [other, gated],
      [{ requirement: gated, enabled: { state: "failed", message: "boom" } }],
    ),
  ).toEqual({ state: "failed", reason: "Gated", message: "boom" });
  // A probe that answered stands over another scope's failed one.
  expect(
    declaredRequirements(
      [gated],
      [
        { requirement: gated, enabled: { state: "failed", message: "boom" } },
        { requirement: gated, enabled: true },
      ],
    ),
  ).toEqual({ state: "known", requirements: [gated] });
});
