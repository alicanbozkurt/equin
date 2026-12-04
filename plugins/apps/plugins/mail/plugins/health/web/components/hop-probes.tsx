import { Component, useEffect, type ErrorInfo, type ReactNode } from "react";
import { boundaryReportSink } from "@plugins/primitives/plugins/error-boundary/web";
import type { Hook } from "@plugins/framework/plugins/hook-value/core";
import { OnScreenScope } from "@plugins/network/plugins/live/plugins/live-state/web";
import type { EmailHopId, EmailHopStatus } from "../../core";
import { EmailFlow } from "../slots";
import { publishHop } from "../internal/store";

/** What a step whose hook threw reports: grey, never green. */
const CRASHED: EmailHopStatus = {
  level: "unknown",
  note: "This check crashed",
};

/**
 * Install a step's verdict while mounted. Keyed by its value (a verdict is
 * small plain data): a hook building an equal object each render re-installs
 * nothing, so the row is not re-rendered.
 */
function usePublish(hop: EmailHopId, status: EmailHopStatus): void {
  const key = JSON.stringify(status);
  useEffect(
    () => publishHop(hop, JSON.parse(key) as EmailHopStatus),
    [hop, key],
  );
}

/** One step's always-on reader: its own component, so its hook is called once, unconditionally. */
function HopProbe({
  hop,
  useHop,
}: {
  hop: EmailHopId;
  useHop: Hook<() => EmailHopStatus>;
}): ReactNode {
  usePublish(hop, useHop());
  return null;
}

function CrashedProbe({ hop }: { hop: EmailHopId }): ReactNode {
  usePublish(hop, CRASHED);
  return null;
}

/** Contains a crashing step to its own dot, and files the crash like every boundary. */
class ProbeBoundary extends Component<
  { hop: EmailHopId; label: string; children: ReactNode },
  { crashed: boolean }
> {
  state = { crashed: false };

  static getDerivedStateFromError(): { crashed: boolean } {
    return { crashed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    const report = {
      error,
      componentStack: info.componentStack ?? null,
      slot: EmailFlow.Hop.id,
      label: this.props.label,
    };
    // One macrotask later, as the health report's own probes do: a crash in
    // the first commit would otherwise beat the reporter's sink registration.
    setTimeout(() => {
      void boundaryReportSink.emit(report);
    }, 0);
  }

  render(): ReactNode {
    return this.state.crashed ? (
      <CrashedProbe hop={this.props.hop} />
    ) : (
      this.props.children
    );
  }
}

/**
 * Mounted once per page (`Core.Root`): one probe per contributed step, each
 * publishing its verdict into the page's step store, which the Email row
 * reads. A step added later (a deferred plugin tier) adds a probe.
 *
 * Like the health report's own probes, they hold no page (live-state's
 * `OnScreenScope`): the Email row they feed draws its own pending state, so
 * a page is ready without them (main, 2026-12-04: page loads "still not done
 * after 5 s — waiting for site-mail-flow.state×5", one per step's probe).
 */
export function EmailHopProbes(): ReactNode {
  const hops = EmailFlow.Hop.useContributions();
  return (
    <OnScreenScope onScreen={false}>
      {hops.map((h) => (
        <ProbeBoundary key={h.hop} hop={h.hop} label={h._pluginId ?? h.hop}>
          <HopProbe hop={h.hop} useHop={h.useHop} />
        </ProbeBoundary>
      ))}
    </OnScreenScope>
  );
}
