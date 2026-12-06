/**
 * The JSON-RPC messages a POST body holds (one, or a batch). Reads a clone so
 * the transport still consumes the original body. Unparseable JSON holds none:
 * the transport answers it with its own JSON-RPC parse error.
 */
export async function bodyMessages(req: Request): Promise<unknown[]> {
  let body: unknown;
  try {
    body = await req.clone().json();
  } catch (err) {
    if (err instanceof SyntaxError) return [];
    throw err;
  }
  return Array.isArray(body) ? body : [body];
}

/** Whether the messages are (or contain) a `tools/list` request. */
export function hasToolsList(messages: readonly unknown[]): boolean {
  return messages.some((m) => methodOf(m) === "tools/list");
}

/**
 * Whether the messages are (or contain) a session's opening request: a 2025
 * `initialize`, or a 2026-07-28 `server/discover` — after either, the client
 * lists its tools.
 */
export function hasHandshake(messages: readonly unknown[]): boolean {
  return messages.some((m) => {
    const method = methodOf(m);
    return method === "initialize" || method === "server/discover";
  });
}

/**
 * Whether the messages hold a request — a message with a method and an id,
 * which the server answers (a notification alone is answered 202, no body).
 */
export function hasRequest(messages: readonly unknown[]): boolean {
  return messages.some(
    (m) =>
      methodOf(m) !== undefined && (m as { id?: unknown }).id !== undefined,
  );
}

function methodOf(m: unknown): string | undefined {
  if (typeof m !== "object" || m === null) return undefined;
  const method = (m as { method?: unknown }).method;
  return typeof method === "string" ? method : undefined;
}

/** Whether the messages are (or contain) a `tools/call` request. */
export function hasToolCall(messages: readonly unknown[]): boolean {
  return messages.some((m) => methodOf(m) === "tools/call");
}

/**
 * Whether the messages are only 2026-07-28 `subscriptions/listen` requests:
 * streams the client holds open for change notifications, which never end on
 * their own. Only, not "contain": a body batching one with a tool call is
 * bounded by the call, and must not be cut mid-way as a standing stream.
 */
export function isListenOnly(messages: readonly unknown[]): boolean {
  return (
    messages.length > 0 &&
    messages.every((m) => methodOf(m) === "subscriptions/listen")
  );
}
