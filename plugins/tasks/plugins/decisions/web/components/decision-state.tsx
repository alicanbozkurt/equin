import type { ReactElement } from "react";
import { paintClass } from "@plugins/primitives/plugins/css/plugins/badge/core";
import { StatusDot } from "@plugins/primitives/plugins/css/plugins/status-dot/web";

/**
 * The "new since you last looked" dot: the primary accent unseen marker, not
 * a status (blue is the live tone).
 */
export function NewMark(): ReactElement {
  return (
    <span title="New since you last looked" aria-label="New">
      <StatusDot colorClass={paintClass("bg-primary")} />
    </span>
  );
}
