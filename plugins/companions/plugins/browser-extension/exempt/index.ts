import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "frame/no-raw-frame",
    paths: ["browser-extension/popup.ts"],
    kind: "sanctioned",
    reason:
      "The extension's own popup, at its chrome-extension:// origin, framing the equin page it is the shell of — no React and no app origin here for the framing primitive to guard; the page accepts the bridge only from this extension's origin.",
  },
  {
    rule: "frame/no-raw-frame",
    paths: ["browser-extension/offscreen.ts"],
    kind: "sanctioned",
    reason:
      "The extension's offscreen recorder, at its chrome-extension:// origin, framing equin's own recorder relay page (the same hello → port handshake as the popup): no React and no app origin here for the framing primitive to guard; the relay accepts the port only from this extension's origin and is served under frame-ancestors of it.",
  },
  {
    rule: "audio-context/no-raw-audio-context",
    paths: ["browser-extension/offscreen.ts"],
    kind: "sanctioned",
    reason:
      "The extension shell may import only core barrels (boundary-config: `browser-extension` → core), so the web audio-context owner is out of reach; the offscreen recorder's one context is resumed and closed by its one session, each awaited.",
  },
  {
    rule: "media-element/no-raw-media-play",
    paths: ["browser-extension/offscreen.ts"],
    kind: "sanctioned",
    reason:
      "The extension shell may import only core barrels, so playMedia is out of reach; the offscreen recorder plays a muted capture stream it owns (for the thumbnail frame), awaited — a refusal fails the start loudly.",
  },
  {
    rule: "web-storage/no-raw-web-storage",
    paths: [
      "browser-extension/popup-trace.ts",
      "browser-extension/self-update.ts",
    ],
    kind: "sanctioned",
    reason:
      "The popup's lifecycle trace, in the localStorage of the extension's own chrome-extension:// origin — no other plugin shares it, so the shared-origin quota the rule guards is not at stake — and the shell may import only core barrels, so defineStore is out of reach. Synchronous storage is the point: each trace event, and the self-update's attempted pair, must land before Chrome closes the popup. Three keys: two capped traces and one attempted pair.",
  },
  {
    rule: "no-raw-websocket",
    paths: ["e2e/cold-open.ts"],
    kind: "sanctioned",
    reason:
      "A measurement script run under bun, not a browser tab: it speaks the DevTools protocol to the toolbar popup's own target (Playwright surfaces no page for an extension popup), so it needs a raw socket to the browser's debugging endpoint — never to equin.",
  },
  {
    rule: "surface-parts:no-spacing-in-feature-css",
    paths: ["."],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "Not migrated to surface parts yet: 1 stylesheet declares padding or margin. The entry goes when this app is built from parts.",
  },
  {
    rule: "mutation-observer-safety/no-raw-mutation-observer",
    paths: ["browser-extension/mobile-view.ts"],
    kind: "sanctioned",
    reason:
      "Runs serialized inside another site's page (chrome.scripting.executeScript), where no app module exists, so it cannot reach watchMutations; and the extension shell may import only core barrels. Its one observer watches one attribute of <html> and reads that attribute — no layout read.",
  },
  {
    rule: "e2e-harness/no-request-interception",
    paths: ["e2e/popup-probe.ts"],
    kind: "sanctioned",
    reason:
      "Stubs the published site (equin.ai) with a static page: only its URL matters to the extension's action; not the app under test.",
  },
] satisfies Exemptions;
