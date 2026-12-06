import type { ReactNode } from "react";
import { useEffect } from "react";
import { assetPath } from "@plugins/infra/plugins/endpoints/core";
import {
  useAssetSrc,
  useFetchEndpoint,
  type FetchEndpoint,
} from "@plugins/infra/plugins/endpoints/web";
import { getAttachmentFile } from "@plugins/infra/plugins/attachments/core";
import { rowOrStale, useLive } from "@plugins/network/plugins/live/web";
import { useImageLoad } from "@plugins/primitives/plugins/overlay/plugins/image-viewer/web";
import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import {
  MAIL_AVATARS_WANT_MAX,
  mailAvatarKey,
  mailAvatars,
  wantMailAvatars,
} from "../../core";
import { createWantQueue, type WantQueue } from "../internal/want-queue";

/** One want queue per transport (its fetcher is stable per transport). */
const queues = new WeakMap<FetchEndpoint, WantQueue>();
function queueFor(fetchEndpoint: FetchEndpoint): WantQueue {
  let q = queues.get(fetchEndpoint);
  if (q === undefined) {
    q = createWantQueue({
      max: MAIL_AVATARS_WANT_MAX,
      // A host without the computer answers unavailable: the initials stay,
      // as they would for a sender with no picture.
      send: (addresses) =>
        // eslint-disable-next-line endpoints/no-void-fetch-endpoint -- fire-and-forget, self-correcting: each avatar's row read answers the want live; a failed want leaves the initials, and the fetcher's rejection is reported
        void fetchEndpoint(wantMailAvatars, {}, { body: { addresses } }),
    });
    queues.set(fetchEndpoint, q);
  }
  return q;
}

/**
 * A sender's picture in the caller's round box (`className`: its size):
 * their Google contact photo or their domain's BIMI logo, else `fallback`
 * (the initials) — also while not known yet, and when it would not load.
 * An address never asked for is asked for once (batched), and its picture
 * appears when resolved.
 */
export function SenderAvatar({
  address,
  className,
  fallback,
}: {
  /** The sender's address; null: no sender (the fallback). */
  address: string | null;
  className: string;
  fallback: ReactNode;
}): ReactNode {
  const id = address === null ? null : mailAvatarKey(address);
  const row = useLive(mailAvatars, { id });
  const fetchEndpoint = useFetchEndpoint();
  const unasked = id !== null && row.status === "ready" && !row.found;
  useEffect(() => {
    if (unasked) queueFor(fetchEndpoint).want(id);
  }, [unasked, id, fetchEndpoint]);
  // Loading, not asked yet, resolving or none: the initials either way.
  const attachmentId = rowOrStale(row)?.attachmentId ?? null;
  if (attachmentId === null) return fallback;
  return (
    <Picture
      attachmentId={attachmentId}
      className={className}
      fallback={fallback}
    />
  );
}

function Picture({
  attachmentId,
  className,
  fallback,
}: {
  attachmentId: string;
  className: string;
  fallback: ReactNode;
}): ReactNode {
  const asset = useAssetSrc(assetPath(getAttachmentFile, { id: attachmentId }));
  if (asset.kind !== "ready") return fallback;
  return (
    <LoadedPicture src={asset.src} className={className} fallback={fallback} />
  );
}

function LoadedPicture({
  src,
  className,
  fallback,
}: {
  src: string;
  className: string;
  fallback: ReactNode;
}): ReactNode {
  const { load, imgKey, imgProps } = useImageLoad(src);
  if (load.kind === "failed") return fallback;
  return (
    <img
      key={imgKey}
      src={src}
      alt=""
      aria-hidden
      {...imgProps}
      className={cn("rounded-full bg-white object-cover", className)}
    />
  );
}
