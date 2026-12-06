import { z } from "zod";

/**
 * The gateway's refusal of an `/api` or `/ws` request on a host naming no app
 * whose path no central route covers (`writeCentralRouteUnknown`,
 * `gateway/central_routes.go`): `404 { reason: "central-route-unknown",
 * route, routeCount, manifestWrittenAt?, message }`. Such a request is a call
 * to central through the gateway, so the refusal means central does not serve
 * the route — its code (and the route manifest it wrote at boot) is older than
 * the caller's, it has not booted, or the route does not exist.
 */
const centralRouteUnknownBody = z.object({
  reason: z.literal("central-route-unknown"),
  route: z.string(),
  routeCount: z.number(),
  manifestWrittenAt: z.string().optional(),
  message: z.string(),
});

/** Whether a response's status and parsed body are the gateway's central-route refusal. */
export function isCentralRouteUnknown(status: number, body: unknown): boolean {
  return status === 404 && centralRouteUnknownBody.safeParse(body).success;
}
