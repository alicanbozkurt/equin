import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { Badge } from "@plugins/primitives/plugins/css/plugins/badge/web";
import type { ReactNode } from "react";
import { useSiteMailHops } from "../internal/use-site-mail-hops";
import { CheckAgain } from "./check-again";

/** The line above the path: the mail check's cadence, its newest send, and Check again. */
export function MailCheckLead() {
  const { lead } = useSiteMailHops();
  if (lead === null) return null;
  return <MailCheckLeadView lead={lead} action={<CheckAgain />} />;
}

/** The lead line; `action` is Check again on the live row. */
export function MailCheckLeadView({
  lead,
  action,
}: {
  lead: string;
  action?: ReactNode;
}) {
  return (
    <Stack direction="row" gap="sm" align="center" wrap>
      <Badge variant="muted" shape="pill">
        Mail check every 4 h
      </Badge>
      <Text variant="caption" tone="muted">
        {lead}
      </Text>
      {action}
    </Stack>
  );
}
