import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  cn,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { useOpenPane } from "@plugins/primitives/plugins/pane/web";
import { PLAIN_GESTURE } from "@plugins/primitives/plugins/link-gesture/core";
import {
  track,
  useReachEvent,
} from "@plugins/apps/plugins/deploy/plugins/analytics/plugins/collect/web";
import { siteFeedMediaAsset } from "@plugins/apps/plugins/deploy/plugins/site-feeds/plugins/box/web";
import { tipsPane } from "../panes";
import { TipCard } from "./tip-card";
import { TipActions } from "./tip-actions";
import type { TipEntry } from "./tips-order";
import "./tips.css";

const prevIcon = symbol("chevron-left");
const nextIcon = symbol("chevron-right");

/**
 * The grid's reader: one tip whole in a dialog, the previous and next tips
 * (in the reader's order and search) as round ‹ › buttons beside it, and ← / →
 * stepping the same way. Each step is the tip's permalink, so Back walks the
 * tips read. Closing drops the `;tip=` key.
 */
export function TipDialog({
  tips,
  entry,
  onClose,
}: {
  tips: readonly TipEntry[];
  entry: TipEntry;
  onClose: () => void;
}) {
  const openPane = useOpenPane();
  const i = tips.indexOf(entry);
  const prev = i > 0 ? tips[i - 1] : undefined;
  const next = i >= 0 ? tips[i + 1] : undefined;
  const step = (to: TipEntry) =>
    openPane.to(tipsPane, { tip: to.id }, { mode: "root", inPlace: true });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        size="lg"
        className="website-tips-dialog"
        onKeyDown={(e) => {
          const to =
            e.key === "ArrowLeft"
              ? prev
              : e.key === "ArrowRight"
                ? next
                : undefined;
          if (to === undefined) return;
          e.preventDefault();
          step(to).open(PLAIN_GESTURE);
        }}
        beside={
          <>
            {prev && <TipStep entry={prev} dir="prev" />}
            {next && <TipStep entry={next} dir="next" />}
          </>
        }
      >
        <DialogTip key={entry.id} entry={entry} />
      </DialogContent>
    </Dialog>
  );
}

/** The tip in the dialog, measured like a list item. */
function DialogTip({ entry }: { entry: TipEntry }) {
  const seen = useReachEvent<HTMLDivElement>("tip_seen", { tip: entry.id });
  return (
    <TipCard
      ref={seen}
      values={entry.values}
      publishedAt={new Date(entry.publishedAt)}
      mediaAsset={(media) => siteFeedMediaAsset(entry.id, media.attachmentId)}
      onMediaOpen={() => track("tip_media_open", { tip: entry.id })}
      title={(text) => (
        <DialogTitle className="website-tip-title">{text}</DialogTitle>
      )}
      footer={<TipActions tip={entry.id} />}
    />
  );
}

/** One of the round ‹ › buttons beside the dialog, its tooltip the tip it opens. */
function TipStep({ entry, dir }: { entry: TipEntry; dir: "prev" | "next" }) {
  const openPane = useOpenPane();
  const name = `${dir === "prev" ? "Previous" : "Next"}: ${entry.values.title}`;
  return (
    <button
      type="button"
      className={cn("website-tips-step", `is-${dir}`)}
      title={entry.values.title}
      aria-label={name}
      {...openPane.link(
        tipsPane,
        { tip: entry.id },
        { mode: "root", inPlace: true },
      )}
    >
      <Icon icon={dir === "prev" ? prevIcon : nextIcon} active />
    </button>
  );
}
