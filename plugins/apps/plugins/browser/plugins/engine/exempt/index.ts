import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "no-raw-websocket",
    paths: ["machine/internal/relay.ts", "machine/internal/resident.ts"],
    kind: "sanctioned",
    reason:
      "Backend-to-host sockets, not a browser tab's: the relay (and main's lease, resident.ts) dials the engine host's Unix socket (`ws+unix://`) and passes the tab's frames through — SharedWebSocket is a browser SharedWorker primitive with no Unix-socket transport.",
  },
  {
    rule: "boundaries/no-platform-api",
    paths: ["shared/code-id.ts"],
    kind: "sanctioned",
    reason:
      "Hashes the host's own source on disk (node:fs, node:crypto); shared because both the host (`bin/`) and the backend that decides whether to replace it (`machine/`) must compute the same id, and no barrel folder both of them may import allows platform APIs. Never imported from web/ or server/.",
  },
  {
    rule: "scroll-safety/no-scrolling-focus",
    paths: ["bin/page-script.ts"],
    kind: "sanctioned",
    reason:
      "Injected into the engine's remote pages, not the app: it can import no app module, so it cannot reach focusElement. Its one focus (a <select> the press opened) passes preventScroll itself.",
  },
  {
    rule: "mutation-observer-safety/no-raw-mutation-observer",
    paths: ["bin/page-script.ts"],
    kind: "sanctioned",
    reason:
      "Injected into the engine's remote pages, not the app: it can import no app module, so it cannot reach watchMutations. Its one observer watches the page's <head> for a title or favicon change and only serializes two strings — no layout read, no subtree walk.",
  },
] satisfies Exemptions;
