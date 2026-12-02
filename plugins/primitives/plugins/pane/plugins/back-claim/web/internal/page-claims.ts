import { createBackClaims, type BackClaims } from "./back-claims";

/**
 * The page's one claim registry — history is one per page, so are its claims.
 * Created on first use, in a browser only.
 */
const page = (() => {
  let claims: BackClaims | null = null;
  return (): BackClaims => {
    if (claims !== null) return claims;
    if (typeof window === "undefined")
      throw new Error(
        "back-claim: no window — Back claims live in a browser page",
      );
    const created = createBackClaims({
      history: window.history,
      location: window.location,
      later: (fn) => void setTimeout(fn, 0),
    });
    // Every router write is announced as `shell:navigate` (pane's
    // HistoryAdapter contract); a traversal reaches `interceptPopState`
    // through the router's one popstate listener.
    window.addEventListener("shell:navigate", () => created.noteWrite());
    claims = created;
    return created;
  };
})();

export function backClaims(): BackClaims {
  return page();
}
