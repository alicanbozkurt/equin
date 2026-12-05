/**
 * Code an outside driver (an agent's `browser_javascript`, evaluated over
 * CDP) runs in the page says so, the way a marked task does: the page cannot
 * mark it itself, and nothing else names it. Evaluated code has no script URL,
 * so LoAF reports its timer callbacks as `(anonymous)` with no source and the
 * stall sampler drops its frames — an agent's benchmark that froze a tab
 * 6.6 s read as the app's freeze with "no JS ran"
 * (report-1796472395-3arahh, report-1796472361-nxqfx7), and its synthetic DOM
 * writes as the app's render loop (report-1796473064-gkilck).
 *
 * The driver wraps its code with {@link wrapDriverScript}: a `begin` event on
 * `document` before the code runs, an `end` once it settles (a navigation
 * mid-script takes the page, and its listeners, with it). Who listens: the
 * stall watch (an open driver script is the `frozenIn` of a stall no app task
 * holds) and the render-loop detector (a driver acting is activity, like input).
 */
export const DRIVER_SCRIPT_EVENT = "equin:driver-script";

/** The task-mark `source` a driver script is recorded under (a stall's `frozenIn`). */
export const DRIVER_MARK_SOURCE = "driver-script";

/** What a driver-script event carries. */
export interface DriverScriptEvent {
  phase: "begin" | "end";
  /** Pairs an `end` with its `begin`. */
  id: string;
  /** What the driver is running: the tool's name (`browser_javascript`). */
  what: string;
}

/**
 * `body` (a function body: `return` gives the result) as an expression that
 * dispatches the begin, awaits the body, and dispatches the end once it
 * returned or threw — or once `maxMs` passed, whichever comes first. The
 * driver gives up on a script after its own bound and leaves it to the page;
 * one that never settles (an await on nothing) must not read as running for
 * the rest of the tab's life, blaming every later freeze on it.
 */
export function wrapDriverScript(
  body: string,
  what: string,
  maxMs: number,
): string {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const detail = (phase: DriverScriptEvent["phase"]) =>
    JSON.stringify({ phase, id, what } satisfies DriverScriptEvent);
  const send = (phase: DriverScriptEvent["phase"]) =>
    `document.dispatchEvent(new CustomEvent(${JSON.stringify(DRIVER_SCRIPT_EVENT)}, { detail: ${detail(phase)} }));`;
  return `(async () => {
  let __equinDriverEnded = false;
  const __equinDriverEnd = () => {
    if (__equinDriverEnded) return;
    __equinDriverEnded = true;
    ${send("end")}
  };
  ${send("begin")}
  const __equinDriverBound = setTimeout(__equinDriverEnd, ${JSON.stringify(maxMs)});
  try {
    return await (async () => { ${body}
    })();
  } finally {
    clearTimeout(__equinDriverBound);
    __equinDriverEnd();
  }
})()`;
}

/** The driver-script event `ev` carries, or null for any other event. */
export function driverScriptOf(ev: Event): DriverScriptEvent | null {
  if (ev.type !== DRIVER_SCRIPT_EVENT || !("detail" in ev)) return null;
  const d = (ev as CustomEvent<unknown>).detail;
  if (
    typeof d === "object" &&
    d !== null &&
    "phase" in d &&
    (d.phase === "begin" || d.phase === "end") &&
    "id" in d &&
    typeof d.id === "string" &&
    "what" in d &&
    typeof d.what === "string"
  )
    return { phase: d.phase, id: d.id, what: d.what };
  throw new Error(
    `${DRIVER_SCRIPT_EVENT} event with a malformed detail: ${JSON.stringify(d)}`,
  );
}
