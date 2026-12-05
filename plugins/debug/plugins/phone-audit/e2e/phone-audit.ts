// Phone audit: loads each route at the Phone device size (390×844) with a
// touch screen and no hover, and reports what a finger cannot use there:
//
//   small-target  hit area under 44 px (hit-tested, so a pseudo-element
//                 extension counts and a neighbour on top does not)
//   hover-only    a control invisible at rest — nothing reveals it on touch
//   overflow      content running past the screen edge
//   off-screen    a control outside the screen no scroller brings in
//   hint-anchor   a hint anchor on screen on a laptop, with nothing to point
//                 at on a phone
//   chrome-parity a chrome action the laptop shows that the phone's ⋯ menu
//                 and its sheets do not offer, or a control hand-written in
//                 desktop chrome outside any chrome region (chrome-parity.ts)
//
// Usage:
//   ./equin run plugins/debug/plugins/phone-audit/e2e/phone-audit.ts \
//     [--routes /agents,/pages] [--path /pages/p/<id>] [--out <dir>] \
//     [--wait <ms>] [--max-list <n>] [--headed]
//
// With no route it audits the demo apps' main routes (DEMO_ROUTES). Per route
// it writes `<out>/<slug>-phone.png` and `<out>/<slug>-annotated.png` (each
// finding outlined in its kind's colour), and once `<out>/phone-audit.json`
// (no --out: a fresh temp dir, printed at the end)
// (every finding, for a before/after diff). A route with no finding passes;
// the run fails when any route has one (report-only until the apps reach 0).

import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "playwright";
import {
  arg,
  numArg,
  pathUrl,
  report,
  snap,
  withBrowser,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";
import { waitForScreenReady } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/plugins/page-ready/core";
import { deviceSize } from "@plugins/primitives/plugins/dom/plugins/device-sizes/core";
import { HINT_ANCHOR_ATTR } from "@plugins/hints/core";
import {
  anchorPresence,
  auditPage,
  drawFindings,
  FINDING_COLOR,
  FINDING_KINDS,
  FINDING_MEANING,
  MIN_TARGET_PX,
  type AnchorPresence,
  type Finding,
  type FindingKind,
  type PageAudit,
} from "./audit-page";
import { desktopChrome, parityFindings, phoneChrome } from "./chrome-parity";

export const e2e = {
  kind: "test",
  target: "build",
  writes: false,
  run: {
    manual: ["heavy"],
    why: "Loads every demo app twice (phone and laptop); a report that fails until the apps reach zero findings.",
  },
} satisfies E2eScript;

/**
 * The demo apps' main routes (Agent manager, Pages, Places, Sonata, Files,
 * Keyboard Party, Prototypes) — the set the phone tasks are measured on.
 */
const DEMO_ROUTES = [
  "/agents",
  "/pages",
  "/places",
  "/sonata",
  "/files",
  "/keyboard-party",
  "/prototypes",
] as const;

/** The hints engine's tip card: drawn over the app, not part of it. */
const NOT_THE_APP = ".hint-card";
const OVERLAY_ID = "phone-audit-overlay";

const single = arg("path");
const routes: readonly string[] =
  arg("routes")
    ?.split(",")
    .map((r) => r.trim())
    .filter(Boolean) ?? (single ? [single] : DEMO_ROUTES);
const waitMs = numArg("wait", 1500);
const maxList = numArg("max-list", 12);
// No --out: a fresh temp dir per run, its path printed with the JSON's.
const out = arg("out") ?? mkdtempSync(join(tmpdir(), "phone-audit-"));
mkdirSync(out, { recursive: true });

const phone = deviceSize("Phone");
const laptop = deviceSize("Laptop");

interface RouteResult {
  route: string;
  url: string;
  audit: PageAudit;
  counts: Record<FindingKind, number>;
  screenshots: string[];
}

const slug = (route: string): string =>
  route.replace(/^\/+|\/+$/g, "").replace(/[^a-z0-9]+/gi, "-") || "root";

async function load(page: Page, url: string): Promise<void> {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  const ready = await waitForScreenReady(page);
  if (ready.kind === "blank")
    throw new Error(`${url} never painted (still one flat colour)`);
  await page.waitForTimeout(waitMs);
}

const r = report("phone audit");
const results: RouteResult[] = [];

await withBrowser(async (h) => {
  const onPhone = await h.session({
    viewport: { width: phone.w, height: phone.h },
    touch: true,
    label: "phone",
  });
  const onLaptop = await h.session({
    viewport: { width: laptop.w, height: laptop.h },
    label: "laptop",
  });

  for (const route of routes) {
    const url = pathUrl(route);
    await load(onLaptop.page, url);
    const laptopAnchors: AnchorPresence = await onLaptop.page.evaluate(
      anchorPresence,
      HINT_ANCHOR_ATTR,
    );
    const laptopChrome = await desktopChrome(onLaptop.page);

    const page = onPhone.page;
    await load(page, url);
    const audit = await page.evaluate(auditPage, {
      minTarget: MIN_TARGET_PX,
      exclude: NOT_THE_APP,
    });
    const phoneAnchors = await page.evaluate(anchorPresence, HINT_ANCHOR_ATTR);
    for (const [key, shown] of Object.entries(laptopAnchors)) {
      if (!shown || phoneAnchors[key] === true) continue;
      audit.findings.push({
        kind: "hint-anchor",
        label: key,
        path: `[${HINT_ANCHOR_ATTR}]`,
        detail:
          key in phoneAnchors
            ? "registered on the phone, but not on screen"
            : "not on the phone page at all",
        box: { x: 0, y: 0, w: 0, h: 0 },
      });
    }

    const prefix = join(out, slug(route));
    const screenshots: string[] = [];
    const plain = await snap(page, prefix, "phone");
    screenshots.push(plain.path);
    await page.evaluate(drawFindings, {
      findings: audit.findings.filter((f) => f.box.w > 0),
      colors: FINDING_COLOR,
      overlayId: OVERLAY_ID,
    });
    const annotated = await snap(page, prefix, "annotated");
    screenshots.push(annotated.path);
    await page.evaluate(
      (id) => document.getElementById(id)?.remove(),
      OVERLAY_ID,
    );

    // Last, as it opens the ⋯ menu and each of its sheets: every chrome
    // action the laptop showed must be reachable there.
    audit.findings.push(
      ...parityFindings(laptopChrome, await phoneChrome(page)),
    );
    const counts = Object.fromEntries(
      FINDING_KINDS.map((k) => [
        k,
        audit.findings.filter((f) => f.kind === k).length,
      ]),
    ) as Record<FindingKind, number>;

    results.push({ route, url, audit, counts, screenshots });
    printRoute(route, audit, counts);
  }
});

function printRoute(
  route: string,
  audit: PageAudit,
  counts: Record<FindingKind, number>,
): void {
  r.note("");
  r.note(
    `${route} — ${audit.controls} controls, document scrolls ${audit.documentOverflowPx} px sideways`,
  );
  for (const kind of FINDING_KINDS) {
    const of = audit.findings.filter((f) => f.kind === kind);
    if (of.length === 0) continue;
    r.note(`  ${kind}: ${of.length}`);
    // One line per distinct control (a list repeats a row's hidden buttons).
    const groups = new Map<string, Finding[]>();
    for (const f of of) {
      const k = `${f.label}\u0000${f.detail}`;
      groups.set(k, [...(groups.get(k) ?? []), f]);
    }
    const lines = [...groups.values()];
    for (const g of lines.slice(0, maxList))
      r.note(`    ${g.length > 1 ? `${g.length}× ` : ""}${line(g[0]!)}`);
    if (lines.length > maxList)
      r.note(`    … ${lines.length - maxList} more (see JSON)`);
  }
  const total = audit.findings.length;
  r.ok(
    `${route}: no phone problems`,
    total === 0,
    FINDING_KINDS.map((k) => `${k} ${counts[k]}`).join(", "),
  );
}

function line(f: Finding): string {
  return `${f.label} — ${f.detail}  [${f.path}]`;
}

// Summary table: one row per route, one column per kind.
const header = ["route", ...FINDING_KINDS, "total"];
const rows = results.map((res) => [
  res.route,
  ...FINDING_KINDS.map((k) => String(res.counts[k])),
  String(res.audit.findings.length),
]);
const widths = header.map((h, i) =>
  Math.max(h.length, ...rows.map((row) => row[i]!.length)),
);
const fmt = (cells: string[]) =>
  cells.map((c, i) => c.padEnd(widths[i]!)).join("  ");
r.note("");
r.note(
  `Phone ${phone.w}×${phone.h}, touch, no hover — min target ${MIN_TARGET_PX} px`,
);
r.note(fmt(header));
for (const row of rows) r.note(fmt(row));
r.note("");
for (const kind of FINDING_KINDS) r.note(`${kind}: ${FINDING_MEANING[kind]}`);

const jsonPath = join(out, "phone-audit.json");
writeFileSync(
  jsonPath,
  JSON.stringify(
    {
      device: { name: "Phone", ...phone, touch: true },
      minTargetPx: MIN_TARGET_PX,
      routes: results,
    },
    null,
    2,
  ),
);
r.note(`wrote ${jsonPath}`);
await r.finish();
