import { expect, test } from "bun:test";
import type { StoredAccount } from "./token-store";
import { applyServiceState } from "./services-disabled";

const account: StoredAccount = {
  kind: "oauth2",
  identity: { accountId: "a" },
  connectedAt: 0,
};
const off = {
  title: "People API",
  activationUrl:
    "https://console.developers.google.com/apis/api/people.googleapis.com/overview?project=1",
  what: "Mail's contact photos",
};

test("a service found off is recorded once; the same report again writes nothing", () => {
  const first = applyServiceState(
    account,
    { service: "people.googleapis.com", disabled: off },
    10,
  );
  expect(first?.servicesDisabled).toEqual([
    { service: "people.googleapis.com", ...off, at: 10 },
  ]);
  expect(
    applyServiceState(
      first!,
      { service: "people.googleapis.com", disabled: off },
      20,
    ),
  ).toBeNull();
});

test("a changed report keeps when it was first found off", () => {
  const first = applyServiceState(
    account,
    { service: "people.googleapis.com", disabled: off },
    10,
  )!;
  const next = applyServiceState(
    first,
    {
      service: "people.googleapis.com",
      disabled: { ...off, what: "something else" },
    },
    20,
  );
  expect(next?.servicesDisabled).toEqual([
    {
      service: "people.googleapis.com",
      ...off,
      what: "something else",
      at: 10,
    },
  ]);
});

test("an answer clears its record only; an answer for a service not off writes nothing", () => {
  expect(
    applyServiceState(account, { service: "x", disabled: null }, 1),
  ).toBeNull();
  const two = applyServiceState(
    applyServiceState(account, { service: "a", disabled: off }, 1)!,
    { service: "b", disabled: off },
    2,
  )!;
  const cleared = applyServiceState(two, { service: "a", disabled: null }, 3);
  expect(cleared?.servicesDisabled?.map((s) => s.service)).toEqual(["b"]);
  const none = applyServiceState(cleared!, { service: "b", disabled: null }, 4);
  expect(none).not.toBeNull();
  expect("servicesDisabled" in none!).toBe(false);
});
