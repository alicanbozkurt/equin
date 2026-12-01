import { Fragment, useState } from "react";
import type { MediaRef } from "@plugins/fields/plugins/media/core";
import {
  parseFormattedText,
  type FormattedText,
} from "@plugins/fields/plugins/formatted-text/core";
import { FormattedTextView } from "@plugins/fields/plugins/formatted-text/web";
import { useAssetSrc } from "@plugins/infra/plugins/endpoints/web";
import { useOpenPane } from "@plugins/primitives/plugins/pane/web";
import { Loading } from "@plugins/primitives/plugins/loading/web";
import { MediaPlayer } from "@plugins/media/plugins/player/web";
import { useReachEvent } from "@plugins/apps/plugins/deploy/plugins/analytics/plugins/collect/web";
import { siteFeedMediaAsset } from "@plugins/apps/plugins/deploy/plugins/site-feeds/plugins/box/web";
import { tipsPane } from "../panes";
import { TipDate } from "./tip-card";
import type { TipEntry } from "./tips-order";
import "./tips.css";

/**
 * The tips as cards, three to a row (two below 960px, one below 760px): each
 * its first screenshot or video as a picture (a tip without one shows the
 * keys its text names), its date, title and whole text. A card opens its tip
 * in the dialog (`TipDialog`) through its permalink (`;tip=`).
 */
export function TipsGrid({ tips }: { tips: readonly TipEntry[] }) {
  return (
    <div className="website-tips-grid">
      {tips.map((entry) => (
        <TipsGridCard key={entry.id} entry={entry} />
      ))}
    </div>
  );
}

/** One card, measured: `tip_seen` once per visit, as the list's items are. */
function TipsGridCard({ entry }: { entry: TipEntry }) {
  const seen = useReachEvent<HTMLElement>("tip_seen", { tip: entry.id });
  const openPane = useOpenPane();
  const first = entry.values.media[0];
  return (
    <article ref={seen} className="website-tips-card">
      {/* The card is a link as a whole: a full-bleed button behind its content
          (`.website-tips-card-open`), as the apps gallery's live cards are. */}
      <button
        type="button"
        className="website-tips-card-open"
        aria-label={entry.values.title}
        {...openPane.link(
          tipsPane,
          { tip: entry.id },
          { mode: "root", inPlace: true },
        )}
      />
      {first ? (
        <TipThumb entryId={entry.id} media={first} />
      ) : (
        <TipKeys text={parseFormattedText(entry.values.body)} />
      )}
      <div className="website-tips-card-body">
        <p className="website-tip-date">
          <TipDate publishedAt={new Date(entry.publishedAt)} />
        </p>
        <h3 className="website-tip-title">{entry.values.title}</h3>
        <p className="website-tip-body">
          <FormattedTextView source={entry.values.body} />
        </p>
      </div>
    </article>
  );
}

/**
 * A tip's first file as the card's picture: a screenshot cropped to the
 * card's 16:10 from its top left; a video playing there as the list's do —
 * muted and looping while it is on screen (`MediaPlayer autoPlay="in-view"`).
 * The card's link lies over it, so a press opens the tip rather than the
 * player's controls.
 */
function TipThumb({ entryId, media }: { entryId: string; media: MediaRef }) {
  const src = useAssetSrc(siteFeedMediaAsset(entryId, media.attachmentId));
  const [failed, setFailed] = useState<string | null>(null);
  if (src.kind === "loading") {
    return <Loading variant="block" className="website-tips-thumb" />;
  }
  if (src.kind !== "ready" || failed !== null) {
    return (
      <div className="website-tips-thumb website-tips-thumb-problem">
        {src.kind === "ready" ? failed : src.message}
      </div>
    );
  }
  return (
    <div className="website-tips-thumb">
      {media.mime.startsWith("video/") ? (
        <MediaPlayer
          kind="video"
          src={src.src}
          label={media.filename}
          autoPlay="in-view"
          silent
          keep={null}
          onError={(error) =>
            setFailed(
              `The video could not be played${error?.message ? `: ${error.message}` : "."}`,
            )
          }
          className="website-tips-thumb-player"
        />
      ) : (
        <img src={src.src} alt="" loading="lazy" decoding="async" />
      )}
    </div>
  );
}

/** Every key cap a formatted text names, in order. */
function keysOf(text: FormattedText): string[] {
  return text.flatMap((n) =>
    n.kind === "key"
      ? [n.text]
      : n.kind === "strong" || n.kind === "link"
        ? keysOf(n.children)
        : [],
  );
}

/**
 * The picture of a tip without a file: the keys its text names, big
 * (`Ctrl + F`), or a bulb when it names none.
 */
function TipKeys({ text }: { text: FormattedText }) {
  const keys = keysOf(text);
  return (
    <div className="website-tips-thumb website-tips-keys" aria-hidden>
      {(keys.length > 0 ? keys : ["💡"]).map((key, i) => (
        <Fragment key={i}>
          {i > 0 && <span>+</span>}
          <kbd>{key}</kbd>
        </Fragment>
      ))}
    </div>
  );
}
