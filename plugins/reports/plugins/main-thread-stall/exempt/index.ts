import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "web-locks/no-raw-navigator-locks",
    paths: ["web/stall-watchdog.worker.ts"],
    kind: "sanctioned",
    reason:
      "The watchdog SharedWorker is bundled whole and may import no other plugin, so it cannot reach webLocks(). It is started only by a tab whose webLocks() is supported (tab-watch.ts), and fails loudly if its own context has none.",
  },
  {
    rule: "e2e-harness/no-cpu-spinner",
    paths: ["e2e/freeze.ts"],
    kind: "sanctioned",
    reason:
      "Not a host load: the spin is injected into ONE page to freeze its main thread, which is the stall the watchdog under test must detect — one renderer thread, for 8 s or until the script crashes that renderer. startCpuLoad spawns processes and cannot freeze a page.",
  },
] satisfies Exemptions;
