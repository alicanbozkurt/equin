import type { RefObject } from "react";
import { railSpaceProps } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";

export interface ScrollSentinelProps {
  sentinelRef: RefObject<HTMLDivElement | null>;
  show: boolean;
}

export function ScrollSentinel({
  sentinelRef,
  show,
}: ScrollSentinelProps): React.ReactElement | null {
  if (!show) return null;
  // Laid out in an app sidebar's icon rail too, so scrolling the rail to
  // its end still loads the next page.
  return <div ref={sentinelRef} {...railSpaceProps} className="h-px" />;
}
