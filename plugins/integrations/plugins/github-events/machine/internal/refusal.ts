/**
 * What a delivery no current forwarder's secret verifies says about its
 * sender, read from the headers GitHub (and the forwarder, which passes them
 * through) put on every delivery — so a 401 in the refusal log is traceable to
 * the hook that sent it instead of a bare "signature does not match".
 */

/** One running forwarder, as the refusal sees it. */
export interface ForwarderHook {
  repo: string;
  /** Its hook on GitHub; `null` until a ping or a verified delivery named it. */
  hookId: string | null;
}

/** The delivery headers a refusal names (all optional: the endpoint is public). */
interface DeliveryHeaders {
  get(name: string): string | null;
}

/**
 * A header value an anonymous caller chose, made safe for one log line:
 * printable ASCII without spaces, at most 80 characters.
 */
function clean(value: string | null): string | null {
  if (value === null) return null;
  const v = value.replace(/[^\x21-\x7e]/g, "?");
  return v.length > 80 ? `${v.slice(0, 80)}…` : v;
}

/** A GitHub hook id: digits only — anything else is never stored. */
export function hookIdOf(value: string | null): string | null {
  return value !== null && /^\d{1,20}$/.test(value) ? value : null;
}

/**
 * Why a delivery no current forwarder signed was refused, in two halves:
 * `body` — the 401 (kept in main's `http-refusals` log, first 300 characters)
 * — states the verdict and echoes only the caller's own headers (event,
 * delivery id, hook id, the hook's target), since anyone can call the
 * endpoint; `detail` adds the running forwarders' repos and hook ids, for
 * the server-side log only. The verdict: the current hook of a repo whose
 * secret still did not verify (the body changed on the way, or the hook's
 * secret is not the one this start set), a hook that is no current
 * forwarder's (a forwarder start that is gone, or another webhook pointed
 * here), or a request without GitHub's hook headers at all.
 */
export function unsignedDelivery(
  headers: DeliveryHeaders,
  current: readonly ForwarderHook[],
): { body: string; detail: string } {
  const event = clean(headers.get("x-github-event")) ?? "(no event)";
  const delivery = clean(headers.get("x-github-delivery")) ?? "(no id)";
  const hook = clean(headers.get("x-github-hook-id"));
  const targetType = clean(
    headers.get("x-github-hook-installation-target-type"),
  );
  const targetId = clean(headers.get("x-github-hook-installation-target-id"));
  const unsigned = headers.get("x-hub-signature-256") === null;
  const head = "signature does not match any forwarder's secret";
  const owner =
    hook === null ? undefined : current.find((f) => f.hookId === hook);
  const verdict =
    hook === null
      ? "not from a GitHub hook (no X-GitHub-Hook-ID)"
      : owner !== undefined
        ? "a current forwarder's hook, yet its secret fails (body changed on the way, or not this start's secret)"
        : "no current forwarder's hook (a forwarder start that is gone, or another webhook pointed here)";
  const sender = [
    `${event} delivery ${delivery}`,
    hook === null ? null : `hook ${hook}`,
    targetType === null ? null : `on ${targetType} ${targetId ?? "?"}`,
    unsigned ? "unsigned" : null,
  ]
    .filter((p) => p !== null)
    .join(", ");
  const hooks =
    current.length === 0
      ? "no forwarder runs on this backend"
      : `current forwarder hooks: ${current.map((f) => `${f.repo}=${f.hookId ?? "not known yet"}`).join(", ")}`;
  return {
    body: `${head}: ${verdict}: ${sender}\n`,
    detail: `refused a delivery: ${verdict}: ${sender}${owner !== undefined ? ` (${owner.repo}'s hook)` : ""}; ${hooks}`,
  };
}
