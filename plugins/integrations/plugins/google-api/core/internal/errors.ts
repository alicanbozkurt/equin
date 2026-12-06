import { z } from "zod";

/**
 * Google's JSON error envelope, as every Google API answers a refusal: the
 * AIP-193 form (`status`, `details` with an ErrorInfo) and the legacy
 * `errors[]` list beside it (`reason`: `rateLimitExceeded`,
 * `accessNotConfigured`, …). Every field past `message` is optional: an API
 * answers the forms it knows.
 */
const ErrorEnvelopeSchema = z.object({
  error: z.object({
    code: z.number().int().optional(),
    message: z.string(),
    status: z.string().optional(),
    errors: z
      .array(z.object({ reason: z.string().optional() }).passthrough())
      .optional(),
    details: z
      .array(
        z
          .object({
            reason: z.string().optional(),
            // ErrorInfo's metadata is string → string; another detail type
            // using the key must not make the whole envelope unreadable
            // (its reason decides retries), so values are read as unknown.
            metadata: z.record(z.string(), z.unknown()).optional(),
          })
          .passthrough(),
      )
      .optional(),
  }),
});

/** An API turned off in the Google Cloud project the OAuth client (or API key) belongs to. */
export interface GoogleDisabledService {
  /** The service id: `people.googleapis.com`. */
  service: string;
  /** Its name in Google's words ("People API"); the id when Google names none. */
  title: string;
  /** The project number, when Google names it. */
  project: string | null;
  /** The console page that turns the API on, when Google gives one. */
  activationUrl: string | null;
}

/** One refusal from a Google API, in Google's words. */
export interface GoogleApiRefusal {
  status: number;
  /**
   * The most specific reason Google gives: the legacy `errors[0].reason`
   * (`rateLimitExceeded`, `notFound`, …), else the ErrorInfo's
   * (`SERVICE_DISABLED`), else the canonical status (`PERMISSION_DENIED`).
   */
  reason: string | null;
  /** Google's message, or what the body was when it is not Google's envelope. */
  message: string;
  /** The API is turned off in the project: a setup the user does, never a retry. */
  serviceDisabled: GoogleDisabledService | null;
}

/** The legacy and AIP-193 spellings of "this API is turned off in the project". */
const DISABLED_REASONS = new Set(["SERVICE_DISABLED", "accessNotConfigured"]);

/** `…/apis/api/<service>/overview?project=<n>` — the link Google writes in the message. */
const ACTIVATION_URL_RE =
  /https:\/\/console\.(?:developers|cloud)\.google\.com\/apis\/api\/([a-z0-9.-]+)\/overview\?project=(\d+)/;

/**
 * A body that is not Google's envelope, in a few words: an HTML page by its
 * title (Google's front end answers one for a URL no API serves and for its
 * own outages), anything else by its first 300 characters.
 */
function bodySummary(text: string): string {
  const trimmed = text.trim();
  if (trimmed === "") return "no body";
  if (trimmed.startsWith("<")) {
    const title = /<title>([^<]*)<\/title>/i.exec(trimmed)?.[1]?.trim();
    return `an HTML page${title ? ` ("${title}")` : ""} instead of an API answer`;
  }
  return trimmed.length > 300 ? `${trimmed.slice(0, 300)}…` : trimmed;
}

/** Google's refusal (`status` and its body's text), read. */
export function readGoogleApiError(
  status: number,
  text: string,
): GoogleApiRefusal {
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch (err) {
    if (!(err instanceof SyntaxError)) throw err;
  }
  const env = ErrorEnvelopeSchema.safeParse(json);
  if (!env.success)
    return {
      status,
      reason: null,
      message: bodySummary(text),
      serviceDisabled: null,
    };
  const error = env.data.error;
  const details = error.details ?? [];
  const legacy = error.errors?.find((e) => e.reason)?.reason;
  const info = details.find((d) => d.reason !== undefined);
  const reason = legacy ?? info?.reason ?? error.status ?? null;
  const disabledInfo = details.find(
    (d) => d.reason !== undefined && DISABLED_REASONS.has(d.reason),
  );
  const disabled =
    disabledInfo !== undefined ||
    (legacy !== undefined && DISABLED_REASONS.has(legacy));
  return {
    status,
    reason,
    message: error.message,
    serviceDisabled: disabled
      ? disabledService(error.message, disabledInfo?.metadata ?? {})
      : null,
  };
}

/**
 * The disabled service, or null when Google names none (an old "Access Not
 * Configured" wording with no link): then there is nothing to tell the user
 * to turn on, and the refusal stays an ordinary one — the reader never throws.
 */
function disabledService(
  message: string,
  raw: Readonly<Record<string, unknown>>,
): GoogleDisabledService | null {
  const metadata: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(raw))
    if (typeof value === "string") metadata[key] = value;
  // The legacy form carries no ErrorInfo: the message's link names both.
  const linked = ACTIVATION_URL_RE.exec(message);
  const service = metadata.service ?? linked?.[1];
  if (service === undefined) return null;
  return {
    service,
    title: metadata.serviceTitle ?? service,
    project:
      metadata.containerInfo ??
      metadata.consumer?.replace(/^projects\//, "") ??
      linked?.[2] ??
      null,
    activationUrl: metadata.activationUrl ?? linked?.[0] ?? null,
  };
}

/**
 * A call to a Google API turned off in the project: a setup state only the
 * user can fix (turn the API on in the console), never a transient failure —
 * a caller records it and stops, it does not retry.
 */
export class GoogleServiceDisabledError extends Error {
  constructor(
    /** What was asked, in words ("People API people/me/connections"). */
    readonly what: string,
    readonly disabled: GoogleDisabledService,
  ) {
    super(
      `${disabled.title} is turned off in Google Cloud project ${disabled.project ?? "(unnamed)"}, so ${what} was refused${disabled.activationUrl ? `: turn it on at ${disabled.activationUrl}` : ""}`,
    );
    this.name = "GoogleServiceDisabledError";
  }
}
