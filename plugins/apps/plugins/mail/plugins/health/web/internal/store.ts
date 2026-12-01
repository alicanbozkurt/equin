import {
  defineInstallSink,
  type InstallSink,
} from "@plugins/primitives/plugins/scope/plugins/install-sink/web";
import {
  EMAIL_HOP_IDS,
  type EmailHopId,
  type EmailHopStatus,
} from "../../core";

/**
 * One installed sink per step of the path: the step's probe (mounted once at
 * the page root, `EmailHopProbes`) fills it, the Email row (inside the health
 * report, another subtree) reads it. Page-global on purpose: a step's verdict
 * is read from global facts (pushed live values), the same for every surface
 * of the page. An empty sink is a step that has not reported yet — `pending`.
 */
const SINKS = Object.fromEntries(
  EMAIL_HOP_IDS.map((hop) => [
    hop,
    defineInstallSink<EmailHopStatus>({
      name: `mail-health.hop.${hop}`,
      what: `the Email row's ${hop} step verdict (installed by its probe at the page root)`,
    }),
  ]),
) as Record<EmailHopId, InstallSink<EmailHopStatus>>;

/** Install a step's verdict; answers the disposer. */
export function publishHop(
  hop: EmailHopId,
  status: EmailHopStatus,
): () => void {
  return SINKS[hop].install(status);
}

/** Every step's published verdict, re-rendering on change. */
export function useHopStatuses(): Partial<Record<EmailHopId, EmailHopStatus>> {
  const out: Partial<Record<EmailHopId, EmailHopStatus>> = {};
  // A fixed list, the same on every render: one subscription per step.
  for (const hop of EMAIL_HOP_IDS) {
    const status = SINKS[hop].useValue();
    if (status !== null) out[hop] = status;
  }
  return out;
}
