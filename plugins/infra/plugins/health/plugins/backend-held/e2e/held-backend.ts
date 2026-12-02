// A held backend, end to end, on THIS checkout's build (never main: the
// harness refuses a writable run there):
//
//   1. a tab has the app open; the gateway is asked whether it speaks the
//      hold watch (gateway/held_page.go — main's gateway runs it once the
//      change that added it has landed and main's deploy handed it over)
//   2. the backend is held with a reason
//      (POST /gateway/worktrees/<ns>/stop?hold=1&reason=…)
//   3. a fresh page load gets the gateway's held page, naming the reason
//   4. the open tab shows the reason over the app (backend-held's notice) —
//      only behind a gateway that speaks the watch; skipped (and said so)
//      behind an older one
//   5. a deploy start (POST /gateway/worktrees/<ns>/restart) releases it:
//      the open tab's notice goes away by itself, and the held page reloads
//      itself into the app
//
// The hold is always released, however the run ends (onBeforeFinish).
//
//   ./equin run plugins/infra/plugins/health/plugins/backend-held/e2e/held-backend.ts [--out <dir>]

import type { Page } from "playwright";
import {
  agentFetch,
  arg,
  boot,
  onBeforeFinish,
  pathUrl,
  report,
  snap,
  targetNamespace,
  withBrowser,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";
import { HOLD_WATCH_HEADER, readHoldWatch } from "../core";

export const e2e = {
  kind: "test",
  target: "build",
  writes: true,
  run: {
    manual: ["stateful"],
    why: "holds this checkout's backend down through the gateway and cold-starts it again: a minute with no backend for anything else using this build (a build's own restart in that window would release the hold mid-run).",
  },
} satisfies E2eScript;

const out = arg("out") ?? "/tmp/backend-held";
const r = report(
  "infra/health/backend-held: a held backend, fresh and open tabs",
);

const REASON = `Migrating PostgreSQL 18 → 19 (e2e ${Date.now().toString(36)})`;
const ns = targetNamespace();
/** How long a hold or a release may take to reach a tab (a socket's reconnect backoff caps at 7.5 s). */
const SHOWN_MS = 30_000;
/** A deploy start cold-boots the backend. */
const RELEASE_MS = 180_000;

let held = false;

async function gateway(path: string): Promise<Response> {
  const res = await agentFetch(`/gateway/worktrees/${ns}${path}`, {
    method: "POST",
  });
  if (!res.ok)
    throw new Error(
      `POST /gateway/worktrees/${ns}${path}: HTTP ${res.status} ${await res.text()}`,
    );
  return res;
}

/** A deploy start: boots the backend on this checkout's spec, which releases the hold. */
async function release(): Promise<void> {
  if (!held) return;
  await gateway("/restart");
  held = false;
}

onBeforeFinish(release);

/** The open tab's notice: the overlay naming the hold's reason. */
const notice = (page: Page) =>
  page.getByRole("status").filter({ hasText: REASON });

await withBrowser(async (h) => {
  const { page, captured } = await h.session();
  await boot(page, pathUrl("/home"), { marker: "[data-health]" });

  // 1. Does the gateway speak the hold watch? Asked believing `held` while
  // the backend is free: a gateway that does answers at once.
  const probe = await readHoldWatch(
    await agentFetch("/", { headers: { [HOLD_WATCH_HEADER]: "held" } }),
  );
  const speaksWatch = probe.kind !== "unsupported";
  r.note(
    speaksWatch
      ? "the gateway speaks the hold watch"
      : "the gateway predates the hold watch (gateway/held_page.go): the open-tab checks are skipped — they run once main's gateway carries it",
  );
  if (speaksWatch)
    r.eq("…and says the backend is not held", probe, {
      kind: "changed",
      hold: { held: false },
    });

  // 2. Hold it.
  await gateway(`/stop?hold=1&reason=${encodeURIComponent(REASON)}`);
  held = true;

  // 3. A fresh page load: the held page.
  const fresh = await h.session();
  const res = await fresh.page.goto(pathUrl("/home"), {
    waitUntil: "domcontentloaded",
  });
  r.eq("a fresh page load is answered 503", res?.status(), 503);
  r.ok(
    "…with the held page naming the reason",
    (await fresh.page.getByRole("heading", { name: REASON }).count()) === 1,
    await fresh.page.content(),
  );
  await snap(fresh.page, out, "1-held-page");

  // 4. The open tab.
  if (speaksWatch) {
    await notice(page).waitFor({ timeout: SHOWN_MS });
    r.ok(
      "the open tab shows the hold's reason",
      await notice(page).isVisible(),
    );
    await snap(page, out, "2-open-tab-held");
  } else {
    r.skip(
      "the open tab shows the hold's reason",
      "the gateway predates the hold watch",
    );
  }

  // 5. Release: a deploy start.
  await release();
  if (speaksWatch) {
    await notice(page).waitFor({ state: "detached", timeout: SHOWN_MS });
    r.ok(
      "once released, the open tab's notice is gone by itself",
      (await notice(page).count()) === 0,
    );
    await snap(page, out, "3-open-tab-released");
  } else {
    r.skip(
      "once released, the open tab's notice is gone by itself",
      "the gateway predates the hold watch",
    );
  }
  await fresh.page
    .locator("[data-health]")
    .first()
    .waitFor({ timeout: RELEASE_MS });
  r.ok(
    "the held page reloaded itself into the app",
    (await fresh.page.locator("[data-health]").count()) > 0,
  );

  r.ok(
    "no uncaught page errors in the open tab",
    captured.pageErrors.length === 0,
    captured.pageErrors.join(" | "),
  );
});

await r.finish();
