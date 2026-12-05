import { z } from "zod";
import { AUTOMATED_BROWSER } from "@plugins/primitives/plugins/scope/plugins/automation/web";
import {
  ARMED_READS_GLOBAL,
  FORCE_READ_GLOBAL,
  ForcedReadSpecSchema,
  type ForcedReadSpec,
  type ForcedReadState,
} from "../core";

export type { ForcedReadState } from "../core";

/**
 * The failure a forced read holds: deliberate, so it is a type of its own.
 * A surface draws it as any failure (it classifies as `loader-failed`, so the
 * capture shows the real error state), but the client never hands it to
 * `resourceErrorReportSink` and never retries it: nothing failed, so nothing
 * is reported. Only a pinned read (`NotificationsClient.forceRead`, or an
 * armed read) makes one.
 */
export class ForcedReadFailure extends Error {
  constructor() {
    super("Forced in the page by an automation script (not a real failure).");
    this.name = "ForcedReadFailure";
  }
}

/**
 * The page-side entry an automation script calls through `page.evaluate`
 * (it cannot import the page's modules): forces one live read the page holds.
 * Installed on automated pages only (`AUTOMATED_BROWSER`), so a visitor's page
 * carries no such global.
 */
export type ForceReadEntry = (
  key: string,
  params: Record<string, string> | undefined,
  to: ForcedReadState,
) => void;

export function installForceReadEntry(entry: ForceReadEntry): void {
  if (!AUTOMATED_BROWSER) return;
  (window as unknown as Record<string, ForceReadEntry>)[FORCE_READ_GLOBAL] =
    entry;
}

let armed: readonly ForcedReadSpec[] | null = null;

/**
 * The reads a script armed before this page loaded (`ARMED_READS_GLOBAL`, set
 * by an init script), parsed once. Empty on a page that is not automated: a
 * visitor's page never reads the global. A malformed list throws — the script
 * that wrote it is wrong, and a capture of the unforced state would be too.
 */
function armedReads(): readonly ForcedReadSpec[] {
  if (armed !== null) return armed;
  const raw: unknown = AUTOMATED_BROWSER
    ? (window as unknown as Record<string, unknown>)[ARMED_READS_GLOBAL]
    : undefined;
  armed = raw === undefined ? [] : z.array(ForcedReadSpecSchema).parse(raw);
  return armed;
}

/**
 * The state an armed read holds `(key, params)` in, or `undefined` when none
 * names it. A spec with no params (or `{}`) names every tuple of its key; one
 * with params names the tuple whose canonical params are exactly those.
 */
export function armedStateOf(
  key: string,
  params: Readonly<Record<string, string>>,
): ForcedReadState | undefined {
  const specs = armedReads();
  if (specs.length === 0) return undefined;
  for (const spec of specs) {
    if (spec.key !== key) continue;
    if (spec.params === undefined || sameParams(spec.params, params))
      return spec.to;
    if (Object.keys(spec.params).length === 0) return spec.to;
  }
  return undefined;
}

function sameParams(
  a: Readonly<Record<string, string>>,
  b: Readonly<Record<string, string>>,
): boolean {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((k) => b[k] === a[k]);
}

/**
 * Tests only (`web/testing`): arm `specs` as if a script's init script had
 * (a jsdom page is not automated), or `null` to read the global again.
 */
export function armReadsForTest(specs: readonly ForcedReadSpec[] | null): void {
  armed = specs === null ? null : z.array(ForcedReadSpecSchema).parse(specs);
}
