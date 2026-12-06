import { implement } from "@plugins/infra/plugins/endpoints/server";
import { serviceEnabled } from "@plugins/auth/core";
import { authServiceEnabled } from "./tables-events";

/**
 * The user says they turned an API on: emitted as is. A false claim costs one
 * consumer run, which finds the API still off and says so again.
 */
export const handleServiceEnabled = implement(
  serviceEnabled,
  async ({ body }) => {
    await authServiceEnabled.emit({
      providerId: body.providerId,
      service: body.service,
    });
  },
);
