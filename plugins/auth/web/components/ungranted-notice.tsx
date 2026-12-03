import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Fill } from "@plugins/primitives/plugins/css/plugins/fill/web";
import { rigidClass } from "@plugins/primitives/plugins/css/plugins/rigid/web";
import { scopeLabel, type AuthAccountState } from "@plugins/auth/core";
import { ConnectButton } from "./connect-button";

/**
 * What this account does not grant, as central computed it for every provider
 * (`ungranted`): scopes main's features asked for, and the read-only scopes
 * agent worktrees are narrowed to. One Reconnect grants both (a connect asks
 * for every held scope, its read-only form, and the scopes passed here).
 */
export function UngrantedNotice({
  providerId,
  status,
}: {
  providerId: string;
  status: AuthAccountState;
}) {
  const main = status.ungranted?.main ?? [];
  const checkouts = status.ungranted?.checkouts ?? [];
  if (main.length === 0 && checkouts.length === 0) return null;
  return (
    <Stack direction="row" gap="sm" align="center">
      <Fill>
        <Stack gap="2xs">
          {main.length > 0 ? (
            <Text as="div" variant="caption" className="text-warning">
              The app asks for access this account does not grant:{" "}
              {main.map(scopeLabel).join(", ")}.
            </Text>
          ) : null}
          {checkouts.length > 0 ? (
            <Text as="div" variant="caption" className="text-warning">
              Agent worktrees get read-only access through{" "}
              {checkouts.map(scopeLabel).join(", ")}, which this account does
              not grant yet — they cannot read it until you reconnect.
            </Text>
          ) : null}
        </Stack>
      </Fill>
      <Stack direction="row" gap="sm" align="center" className={rigidClass()}>
        <ConnectButton
          providerId={providerId}
          scopes={main}
          label="Reconnect"
        />
      </Stack>
    </Stack>
  );
}
