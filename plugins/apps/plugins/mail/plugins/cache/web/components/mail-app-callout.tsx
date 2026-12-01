import { useLive } from "@plugins/network/plugins/live/web";
import { foldResource } from "@plugins/network/plugins/live/plugins/live-state/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { MailProviderConnect } from "@plugins/apps/plugins/mail/plugins/provider/web";
import { mailAccountStatus, type MailAccountStatus } from "../../core";

/**
 * The Mail app step's diagnosis on the Email row: a lost connection names
 * what it stops (new mail, and any round trip read through it) and offers
 * the provider's own reconnect; a failing sync says it keeps retrying.
 */
export function MailAppCalloutView({ status }: { status: MailAccountStatus }) {
  if (status.kind === "not-connected") {
    return (
      <Stack gap="sm">
        <Text as="p" variant="caption">
          <strong>The Mail app lost access to {status.address}.</strong> No new
          mail arrives, and a round trip read through it can't be checked.
        </Text>
        <MailProviderConnect message={status.message} />
      </Stack>
    );
  }
  return (
    <Text as="p" variant="caption">
      Mail shows what it has cached and keeps retrying; new mail arrives once
      the account answers again.
    </Text>
  );
}

export function MailAppCallout() {
  // The callout shows only on a broken Mail app step, which the same read
  // already answered: loading, failed or absent here draws nothing extra.
  return foldResource(useLive(mailAccountStatus), {
    loading: () => null,
    error: () => null,
    ready: (status) => <MailAppCalloutView status={status} />,
  });
}
