/** How far a delivery's `svix-timestamp` may be from now (replay window). */
export const SVIX_TOLERANCE_MS = 5 * 60_000;

/** The three headers a Svix-signed webhook delivery carries. */
export interface SvixHeaders {
  id: string | null;
  timestamp: string | null;
  signature: string | null;
}

export type SvixVerdict = { ok: true } | { ok: false; reason: string };

/** The headers of a request, as {@link verifySvixSignature} reads them. */
export function svixHeadersOf(headers: Headers): SvixHeaders {
  return {
    id: headers.get("svix-id"),
    timestamp: headers.get("svix-timestamp"),
    signature: headers.get("svix-signature"),
  };
}

/**
 * Verify a Svix-signed webhook delivery (what Resend's webhooks are) over its
 * RAW body, before anything of it is parsed: the signed content is
 * `<svix-id>.<svix-timestamp>.<body>`, HMAC-SHA256 keyed by the base64 key
 * after the secret's `whsec_` prefix; `svix-signature` lists space-separated
 * `v1,<base64>` entries (several while a secret rotates) and any one
 * matching passes, compared in constant time. WebCrypto, so it runs on every
 * host. A timestamp more than
 * {@link SVIX_TOLERANCE_MS} from `nowMs` is refused, so a captured delivery
 * cannot be replayed later.
 */
export async function verifySvixSignature(
  secret: string,
  headers: SvixHeaders,
  body: Uint8Array,
  nowMs: number,
): Promise<SvixVerdict> {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) {
    return {
      ok: false,
      reason: "missing svix-id, svix-timestamp or svix-signature",
    };
  }
  if (!/^\d+$/.test(timestamp)) {
    return { ok: false, reason: "svix-timestamp is not a number of seconds" };
  }
  if (Math.abs(nowMs - Number(timestamp) * 1000) > SVIX_TOLERANCE_MS) {
    return {
      ok: false,
      reason: "svix-timestamp is outside the 5-minute window",
    };
  }
  const expected = await hmac(secret, id, timestamp, body);
  for (const entry of signature.split(" ")) {
    const comma = entry.indexOf(",");
    if (comma === -1 || entry.slice(0, comma) !== "v1") continue;
    const given = fromBase64(entry.slice(comma + 1));
    if (given !== null && constantTimeEqual(given, expected)) {
      return { ok: true };
    }
  }
  return { ok: false, reason: "no v1 signature matches" };
}

/** Sign a body as Svix does — for tests (and a local stand-in sender). */
export async function svixSignature(
  secret: string,
  id: string,
  timestamp: string,
  body: string,
): Promise<string> {
  const mac = await hmac(secret, id, timestamp, new TextEncoder().encode(body));
  return `v1,${btoa(String.fromCharCode(...mac))}`;
}

/** HMAC-SHA256 of `<id>.<timestamp>.<body>`, keyed by the secret's base64 after `whsec_`. */
async function hmac(
  secret: string,
  id: string,
  timestamp: string,
  body: Uint8Array,
): Promise<Uint8Array> {
  const keyBytes = fromBase64(
    secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret,
  );
  if (keyBytes === null) {
    throw new Error(
      "RESEND_WEBHOOK_SECRET is not a Svix signing secret (whsec_ then base64)",
    );
  }
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const prefix = new TextEncoder().encode(`${id}.${timestamp}.`);
  const signed = new Uint8Array(prefix.length + body.length);
  signed.set(prefix);
  signed.set(body, prefix.length);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, signed));
}

/** Standard base64 to bytes; null for anything that is not base64. */
function fromBase64(text: string): Uint8Array<ArrayBuffer> | null {
  let binary: string;
  try {
    binary = atob(text);
  } catch (err) {
    if (err instanceof DOMException) return null;
    throw err;
  }
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

/** Equal bytes, in time that depends on the length alone. */
function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}
