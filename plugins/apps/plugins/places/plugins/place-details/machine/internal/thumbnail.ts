import { wallNow } from "@plugins/packages/plugins/deadline/core";
import { rename } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { getPlacesClient } from "@plugins/integrations/plugins/google-maps/machine";
import { PlacesApiError } from "@plugins/integrations/plugins/google-maps/plugins/places-api/core";
import {
  placePhoto,
  placePhotoNames,
} from "@plugins/integrations/plugins/google-maps/plugins/places-api/machine";
import { mapsBudgetNow } from "@plugins/integrations/plugins/google-maps/plugins/usage/server";
import { createInflight } from "@plugins/packages/plugins/inflight/core";
import { GOOGLE_PLACE_ID_PATTERN, THUMBNAIL_PHOTOS } from "../../core";
import { placeThumbnailDir } from "../../data-dirs";

/** Thumbnail width: twice a gallery card's cover, for a sharp hi-dpi tile. */
const THUMBNAIL_WIDTH = 480;

/** How long "Google has no photo of it" is believed before asking again. */
const NO_PHOTO_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** The image types Google serves place photos as, and their file extensions. */
const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

type Thumbnail =
  | { kind: "image"; file: ReturnType<typeof Bun.file> }
  | { kind: "no-photo" }
  | { kind: "photos-paused" }
  | { kind: "maps-not-configured" };

// Concurrent asks for one thumbnail (a gallery opened in two tabs) share one
// fetch, and a search card's photos asked together share one names lookup.
const inflight = createInflight("place-thumbnail");
const namesInflight = createInflight("place-thumbnail-names");

/** One cached thumbnail: a place id and which of its photos. */
interface ThumbKey {
  id: string;
  n: number;
}

/**
 * The cache file stem: `<id>` for the first photo (the gallery cover's name
 * from before there were several), `<id>.<n>` for the others — `.` is never in
 * a place id, so no stem can be another's.
 */
function stemOf({ id, n }: ThumbKey): string {
  return n === 0 ? id : `${id}.${n}`;
}

/**
 * Serve one Google place's `n`th thumbnail (default its first) from the disk
 * cache, fetching it once on a miss: the photo names (free, IDs Only) then
 * that photo at `THUMBNAIL_WIDTH` (one Place Photo call — the only billed one,
 * ever, per place and photo). Long-lived browser cache on a hit: the bytes
 * never change.
 */
export async function handlePlaceThumbnail(req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const id = q.get("id") ?? "";
  if (!GOOGLE_PLACE_ID_PATTERN.test(id)) {
    return new Response("not a Google place id", { status: 400 });
  }
  const n = Number(q.get("n") ?? 0);
  if (!Number.isInteger(n) || n < 0 || n >= THUMBNAIL_PHOTOS) {
    return new Response("not a thumbnail index", { status: 400 });
  }
  const key = { id, n };
  const thumb = await inflight.run(stemOf(key), () => thumbnail(key));
  switch (thumb.kind) {
    case "image":
      return new Response(thumb.file, {
        headers: { "cache-control": "private, max-age=2592000, immutable" },
      });
    case "no-photo":
      return new Response("no photo of this place", {
        status: 404,
        headers: { "cache-control": "private, max-age=86400" },
      });
    case "photos-paused":
      // Not kept (no `.none`, no browser cache): next month it is fetched.
      return new Response("this month's free Google photo quota is used", {
        status: 429,
      });
    case "maps-not-configured":
      return new Response("Google Maps is not set up", { status: 503 });
  }
}

async function thumbnail(key: ThumbKey): Promise<Thumbnail> {
  const { id, n } = key;
  const cached = await readCached(key);
  if (cached !== null) return cached;

  const maps = await getPlacesClient();
  if (!maps.ok) return { kind: "maps-not-configured" };
  if (!(await mapsBudgetNow()).withinBudget("place-photo")) {
    return { kind: "photos-paused" };
  }
  let image: Response;
  try {
    const names = await namesInflight.run(id, () =>
      placePhotoNames(maps.client, id),
    );
    const name = names[n];
    if (name === undefined) return await markNoPhoto(key);
    image = await placePhoto(maps.client, name, THUMBNAIL_WIDTH);
  } catch (err) {
    // Google refused the id (it no longer knows the place) or the fresh photo
    // name: nothing to show, as with a place without photos.
    if (
      err instanceof PlacesApiError &&
      err.status >= 400 &&
      err.status < 500
    ) {
      return await markNoPhoto(key);
    }
    throw err;
  }
  const type = (image.headers.get("content-type") ?? "").split(";")[0] ?? "";
  const ext = EXTENSIONS[type];
  if (ext === undefined) {
    throw new Error(
      `Place photo ${n} of ${id} came back as ${type || "no type"}`,
    );
  }
  const path = placeThumbnailDir.file(`${stemOf(key)}.${ext}`);
  await writeAtomic(path, new Uint8Array(await image.arrayBuffer()));
  return { kind: "image", file: Bun.file(path) };
}

/** The kept answer for `key`, or `null` when there is none (or it has expired). */
async function readCached(key: ThumbKey): Promise<Thumbnail | null> {
  const stem = stemOf(key);
  for (const ext of Object.values(EXTENSIONS)) {
    const file = Bun.file(placeThumbnailDir.file(`${stem}.${ext}`));
    if (await file.exists()) return { kind: "image", file };
  }
  const none = Bun.file(placeThumbnailDir.file(`${stem}.none`));
  if (
    (await none.exists()) &&
    wallNow("expiry") - none.lastModified < NO_PHOTO_TTL_MS
  )
    return { kind: "no-photo" };
  return null;
}

async function markNoPhoto(key: ThumbKey): Promise<Thumbnail> {
  await writeAtomic(
    placeThumbnailDir.file(`${stemOf(key)}.none`),
    new Uint8Array(),
  );
  return { kind: "no-photo" };
}

/** Temp file + rename: a concurrent reader never sees a half-written image. */
async function writeAtomic(path: string, bytes: Uint8Array): Promise<void> {
  await placeThumbnailDir.ensure();
  const tmp = placeThumbnailDir.file(`.${randomUUID()}.tmp`);
  await Bun.write(tmp, bytes);
  await rename(tmp, path);
}
