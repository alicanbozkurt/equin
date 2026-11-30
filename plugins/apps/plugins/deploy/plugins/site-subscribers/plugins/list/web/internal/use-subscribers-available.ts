import { useShipsGate } from "@plugins/apps/plugins/deploy/plugins/host-query/web";
import { INTAKE_PLUGIN_ID } from "./intake-plugin-id";

/**
 * The tab gate: does the deployment's composition ship the intake? `true`
 * while loading (the tab shows its own loading state rather than popping in a
 * frame late) and when the answer failed, so the tab can show that failure.
 */
export function useSubscribersAvailable({
  deploymentId,
}: {
  deploymentId: string;
}): boolean {
  return useShipsGate(deploymentId, INTAKE_PLUGIN_ID);
}
