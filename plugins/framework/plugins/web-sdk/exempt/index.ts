import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "endpoints/no-raw-web-fetch",
    paths: ["core/page-reach.ts"],
    kind: "sanctioned",
    reason:
      "askPageHost asks whether the page's own host answers at all (a HEAD of the origin's root, any status an answer) after a module load failed with no loss of reach seen — WebKit refuses every request of a page whose navigation started, the event-less signal the plugin loader needs. It runs before any plugin or transport has loaded (a boot-time load can fail too), and its question is the network's answer, not the backend's: no endpoint or live read can stand in.",
  },
] satisfies Exemptions;
