import type { ReactNode } from "react";
import { Button } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";

/**
 * A row's next step (Release, Deploy, Restart site): the one button a row
 * draws on its own line, in its `actions`. Every row draws it through this
 * component, so the steps of two rows look the same — the variant is the
 * report's, never the contributor's. `onClick` returning a promise pends the
 * button until it settles; `pending` holds it pending from outside (a run
 * already under way).
 */
export function HealthStepButton({
  children,
  tooltip,
  disabled = false,
  pending = false,
  onClick,
}: {
  children: ReactNode;
  tooltip: string;
  disabled?: boolean;
  pending?: boolean;
  onClick?: () => void | Promise<void>;
}) {
  return (
    <Button
      variant="secondary"
      disabled={disabled}
      tooltip={tooltip}
      loading={pending}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}
