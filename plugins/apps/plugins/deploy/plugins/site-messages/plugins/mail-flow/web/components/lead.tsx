import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { Badge } from "@plugins/primitives/plugins/css/plugins/badge/web";
import { useSiteMailHops } from "../internal/use-site-mail-hops";

/** The line above the path: the mail check's cadence and its newest send. */
export function MailCheckLead() {
  const { lead } = useSiteMailHops();
  if (lead === null) return null;
  return <MailCheckLeadView lead={lead} />;
}

export function MailCheckLeadView({ lead }: { lead: string }) {
  return (
    <Stack direction="row" gap="sm" align="center" wrap>
      <Badge variant="muted" shape="pill">
        Mail check every 4 h
      </Badge>
      <Text variant="caption" tone="muted">
        {lead}
      </Text>
    </Stack>
  );
}
