import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import { useCopyToClipboard } from "@plugins/primitives/plugins/copy-to-clipboard/web";
import { useOpenPane } from "@plugins/primitives/plugins/pane/web";
import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { track } from "@plugins/apps/plugins/deploy/plugins/analytics/plugins/collect/web";
import { DISCORD_URL } from "@plugins/apps/plugins/website/plugins/shell/core";
import { tipsPane } from "../panes";
import "./tips.css";

const linkIcon = symbol("link");
const checkIcon = symbol("check");
const forumIcon = symbol("forum");

/**
 * What a reader can do with one tip: copy its permalink (the tips page opened
 * on it — `tipsPane`'s `;tip=` key), or talk about it on Discord.
 */
export function TipActions({ tip }: { tip: string }) {
  const openPane = useOpenPane();
  const href = openPane.to(tipsPane, { tip }, { mode: "root" }).href();
  const { copy, copied } = useCopyToClipboard(
    () => new URL(href, window.location.href).href,
    1600,
  );
  return (
    <div className="website-tip-actions">
      <button
        type="button"
        className={cn("website-tip-action", copied && "is-done")}
        onClick={() => {
          copy();
          track("tip_link_copy", { tip });
        }}
      >
        <Icon icon={copied ? checkIcon : linkIcon} active />
        <span>{copied ? "Copied" : "Copy link"}</span>
      </button>
      <a
        className="website-tip-action"
        href={DISCORD_URL}
        target="_blank"
        rel="noopener"
        onClick={() => track("tip_discuss", { tip })}
      >
        <Icon icon={forumIcon} active />
        <span>Discuss on Discord</span>
      </a>
    </div>
  );
}
