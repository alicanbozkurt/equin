import { getConfig, watchConfig } from "@plugins/config_v2/server";
import { reportServerError } from "@plugins/framework/plugins/server-core/core";
import { crashFieldsOf } from "@plugins/packages/plugins/error-subject/core";
import { isMain } from "@plugins/infra/plugins/runtime-identity/core";
import { defineWarmup } from "@plugins/infra/plugins/warmup/server";
import { browserEngineConfig } from "../../core";
import { HOLD_PATH } from "../../shared/host-files";
import { engineSocketPath, ensureHost } from "./host-client";

/**
 * "Keep the browser engine running": main's backend holds a lease on the
 * engine host (a socket on `HOLD_PATH`) while the setting is on. The host
 * then starts its Chromium at once and never exits for idleness, so a page
 * opens without waiting for Chromium. The lease is this process's: when main
 * restarts (every push) the old backend's lease closes and the new one's boot
 * takes it again; a backend that dies lets the host idle out as before.
 *
 * Main only: the host is one per machine, and worktree backends come and go.
 */

let wanted = false;
let lease: WebSocket | null = null;
let taking: Promise<void> | null = null;

function keepRunning(): boolean {
  return isMain() && getConfig(browserEngineConfig).keepRunning;
}

function report(err: unknown): void {
  reportServerError({
    message: `[browser-engine] keeping the browser engine running failed: ${err instanceof Error ? err.message : String(err)}`,
    ...crashFieldsOf(err),
  });
}

/** Take the lease if wanted and not held: a running host first (launched or replaced). */
function take(): Promise<void> {
  taking ??= takeOnce().finally(() => {
    taking = null;
  });
  return taking;
}

async function takeOnce(): Promise<void> {
  if (!wanted || lease) return;
  await ensureHost();
  if (!wanted || lease) return;
  const ws = new WebSocket(`ws+unix://${engineSocketPath()}:${HOLD_PATH}`);
  lease = ws;
  let opened = false;
  await new Promise<void>((resolve, reject) => {
    ws.onopen = () => {
      opened = true;
      resolve();
    };
    ws.onclose = (e) => {
      if (lease === ws) lease = null;
      if (!opened) {
        reject(
          new Error(
            `the host refused the lease (close ${e.code}${e.reason ? `: ${e.reason}` : ""})`,
          ),
        );
        return;
      }
      // The lease ended for a fault (the host's Chromium did not start, it
      // refused what it got, or it crashed — 1006): reported, not taken
      // again — a fault to see, not repeat. The next boot or switch of the
      // setting tries again, and a tab's attach relaunches the host anyway.
      if (e.code !== 1000 && e.code !== 1001) {
        report(
          new Error(`the host ended the lease (close ${e.code}: ${e.reason})`),
        );
        return;
      }
      // The host closed cleanly (an upgrade replaced it, or it was told to
      // shut down): take the lease on the host that comes next. A lease that never opened is
      // not taken again either (above).
      if (wanted) take().catch(report);
    };
  });
}

/** Let the lease go: the setting turned off, or this backend is going. */
export function releaseLease(): void {
  wanted = false;
  const ws = lease;
  lease = null;
  ws?.close(1000, "keep running turned off");
}

/** Main's boot: take the lease when the setting is on. */
export const residentAtMainBoot = defineWarmup({
  name: "browser-engine.resident",
  description:
    "When Keep the browser engine running is on: starts the Browser app's Chromium so the first page opens without waiting for it.",
  scope: "host",
  run: async () => {
    wanted = keepRunning();
    await take();
  },
});

/** The setting flipped: take the lease (on) or let it go (off). */
export function followResidentSwitch(): void {
  if (!isMain()) return;
  watchConfig(browserEngineConfig, () => {
    if (keepRunning()) {
      wanted = true;
      take().catch(report);
    } else {
      releaseLease();
    }
  });
}
