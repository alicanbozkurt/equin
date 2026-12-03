import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { ConnectButton } from "@plugins/auth/web";
import { gapSentence } from "../internal/gaps";
import { useAccountGaps } from "../internal/use-accounts-health";

/** One Reconnect per account that needs it — asking again for what main lacks (a connect also asks for every held scope and its read-only form). */
export function AccountsReconnect() {
  const gaps = useAccountGaps();
  if (gaps === null || gaps.length === 0) return null;
  return (
    <Stack direction="row" gap="sm" align="center">
      {gaps.map((gap) => (
        <ConnectButton
          key={gap.providerId}
          providerId={gap.providerId}
          scopes={gap.main}
          label={gaps.length === 1 ? "Reconnect" : `Reconnect ${gap.name}`}
        />
      ))}
    </Stack>
  );
}

/** Each account's gap in a sentence. */
export function AccountsGapDetail() {
  const gaps = useAccountGaps();
  if (gaps === null || gaps.length === 0) return null;
  return (
    <Stack gap="2xs">
      {gaps.map((gap) => (
        <Text key={gap.providerId} variant="caption" tone="muted">
          {gapSentence(gap)}
        </Text>
      ))}
    </Stack>
  );
}
