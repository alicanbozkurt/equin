import { z } from "zod";
import { RefusalCallerSchema } from "./line";
import { UNUSUAL_FLOOR, UNUSUAL_RATIO } from "./rule";

/** The report kind the unusual-refusals watch files. */
export const UNUSUAL_REFUSAL_KIND = "unusual-refusal";

const SampleSchema = z.object({
  t: z.number(),
  path: z.string(),
  message: z.string().nullable(),
  caller: RefusalCallerSchema.optional(),
});

/** What an `unusual-refusal` report carries. */
export const UnusualRefusalPayloadSchema = z.object({
  /** The counted key (`<status> <METHOD> <route> [<kind>]`): the report's fingerprint. */
  key: z.string(),
  route: z.string(),
  status: z.number().int(),
  kind: z.string().nullable(),
  trigger: z.enum(["new", "unusual"]),
  /** The key's refusals in the last hour when it was reported. */
  windowCount: z.number().int(),
  /** Unusual only: the normal busy hour (95th percentile of the last 7 days' hours), and the threshold it crossed. */
  normalBusyHour: z.number().int().optional(),
  threshold: z.number().int().optional(),
  /** The key's previous refusal before this episode (epoch ms), or null when never seen. */
  previousSeen: z.number().nullable(),
  /** The key's latest refusals, newest last. */
  samples: z.array(SampleSchema).max(10),
});
export type UnusualRefusalPayload = z.infer<typeof UnusualRefusalPayloadSchema>;

/** The report's one line. */
export function unusualRefusalMessage(p: UnusualRefusalPayload): string {
  const what = `${p.route} answered ${p.status}${p.kind === null ? "" : ` (${p.kind})`}`;
  return p.trigger === "new"
    ? `New refusal: ${what}, not seen in the last 7 days`
    : `Unusual refusals: ${what} ${p.windowCount}× in the last hour, normal busy hour ${p.normalBusyHour ?? 0}×`;
}

/** The rule in words, for a report's body. */
export const UNUSUAL_REFUSAL_RULE = `A refusal is reported when its key (route, status, and the kind its body names) had none in the last 7 days — for a named kind, on no route at all — or when the key's refusals in the last hour reach max(${UNUSUAL_FLOOR}, ${UNUSUAL_RATIO} × its normal busy hour — the 95th percentile of its hourly counts over the last 7 days). One report per episode; an episode ends after an hour with neither.`;
