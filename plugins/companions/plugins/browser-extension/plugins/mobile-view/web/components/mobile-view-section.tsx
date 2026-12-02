import { useEffect, useState } from "react";
import { PanelSection, PanelTile } from "@plugins/companions/plugins/panel/web";
import {
  useExtensionHost,
  type ExtensionMobileView,
} from "@plugins/companions/plugins/browser-extension/web";
import type { MobileViewState } from "@plugins/companions/plugins/browser-extension/core";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import { Row } from "@plugins/primitives/plugins/css/plugins/row/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { SwitchIndicator } from "@plugins/primitives/plugins/css/plugins/switch/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { yieldClass } from "@plugins/primitives/plugins/css/plugins/yield/web";
import { symbol } from "@plugins/ui/plugins/icons/core";

const phoneIcon = symbol("phone-iphone");

/**
 * The Mobile view switch, about the tab the popup was opened on. Shown only
 * on an equin page (one that stamps its Mobile view) and with a shell that
 * can switch it.
 */
export function MobileViewSection() {
  const host = useExtensionHost();
  if (host.kind !== "present" || host.mobileView === null) return null;
  return <MobileViewBody mobileView={host.mobileView} />;
}

function MobileViewBody({ mobileView }: { mobileView: ExtensionMobileView }) {
  const [state, setState] = useState<MobileViewState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [readError, setReadError] = useState<Error | null>(null);
  useEffect(() => {
    mobileView
      .read()
      .then(setState, (err: unknown) =>
        setReadError(err instanceof Error ? err : new Error(String(err))),
      );
  }, [mobileView]);
  // A broken read throws to the section's error boundary.
  if (readError !== null) throw readError;
  // Not known yet, or not an equin page: nothing to switch.
  if (state === null || state.kind === "unsupported") return null;
  const on = state.on;
  const toggle = () => {
    setError(null);
    mobileView.set(!on).then(
      () => setState({ kind: "ready", on: !on }),
      (err: unknown) =>
        setError(err instanceof Error ? err.message : String(err)),
    );
  };
  return (
    <PanelSection label="This tab">
      <Row
        icon={<PanelTile symbol={phoneIcon} color="sky" />}
        onClick={toggle}
        role="switch"
        aria-checked={on}
        actions={<SwitchIndicator checked={on} />}
        actionsAlwaysVisible
      >
        <Stack gap="none" className={yieldClass("x")}>
          <Line>
            <Text>Mobile view</Text>
          </Line>
          <Line>
            <Text
              variant="caption"
              tone={error === null ? "muted" : "destructive"}
            >
              {error ??
                (on
                  ? "In a phone-sized window — off moves it back"
                  : "A phone-sized window, drawn as a phone's")}
            </Text>
          </Line>
        </Stack>
      </Row>
    </PanelSection>
  );
}
