import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";

export { useClaimBack } from "./internal/use-claim-back";
export { backClaims } from "./internal/page-claims";
export {
  BACK_CLAIM_MARK,
  type BackClaims,
  type HistoryMode,
} from "./internal/back-claims";

export default {
  description:
    "Back claims: useClaimBack(active, onBack) — while active, the next press of Back (Android's system Back, the browser's Back) runs onBack instead of navigating, the way an Android app closes its sheet or leaves selection mode first. A claim holds one same-URL sentinel history entry on top; the pane router's popstate asks backClaims().interceptPopState() first, and its writes go through routeWrite (a push over a sentinel replaces it). A sentinel left by a claim closed otherwise (✕, Escape) is never unwound with history.back(): the next push replaces it, and a press that only crosses it is skipped on through. A background tab's claims never count (setTabGate, installed by the tabs layer). A leaf, so ui-kit's sheets and multi-select reach it without importing pane.",
  contributions: [],
} satisfies PluginDefinition;
