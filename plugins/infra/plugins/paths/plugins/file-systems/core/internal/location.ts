import { z } from "zod";
import {
  assetKey,
  type AssetPath,
} from "@plugins/infra/plugins/endpoints/core";

/**
 * The file systems a file can live in — a closed set both runtimes name (the
 * reads are declared per system in `./reads.ts`):
 *
 * - `computer` — the computer's disk: absolute paths, or `~`-rooted under the
 *   user's home. Served by host-fs's machine half (desktop only).
 * - `browser` — a browser host's own storage, laid out like a home folder:
 *   `~` is its root, the apps' folders sit under the hidden `~/.equin/`
 *   (data-files' roots, at their data dir). Served only by a browser host.
 * - `checkout` — one checkout's files (`checkout` is the workspace id the code
 *   reads take: an attempt id, `"main"`, `"self"`, or a checkout's absolute
 *   root), read as on disk now or AS OF `version` (a git ref: `HEAD`, `main`,
 *   a sha). Read-only, served by code-explorer's machine half.
 */
export type FileSystemKind = "computer" | "browser" | "checkout";

/**
 * Where a file is: a path in one file system. What every file reader takes
 * (file-viewer's renderers, the Files preview) — it hands the location to the
 * reads (`useFileText`, `useFileBytes`, `fileUrl`) and never branches on `fs`.
 */
export type FileLocation =
  | { fs: "computer"; path: string }
  | { fs: "browser"; path: string }
  | { fs: "checkout"; checkout: string; path: string; version?: string };

/**
 * A file no file system holds — the bytes one GET endpoint serves (a mail
 * attachment, any other byte source of a plugin's own): read through its
 * {@link AssetPath} over the subtree's transport, as an element loads it.
 * It has no folder, no stat and no live change signal — what the endpoint
 * serves is the file.
 */
export interface AssetFile {
  fs: "asset";
  asset: AssetPath;
  /** The file's name (`invoice.pdf`) — what a reader types it by and titles it with. */
  path: string;
  /**
   * The file's type as its owner declared it (`text/calendar`, `application/pdf`):
   * what a reader types it by beside its name, since the name may not say (a
   * mail part with no file name reaches the viewer as `Attachment`).
   */
  contentType: string;
  /**
   * Whose bytes they are: `own` — the user's or the app's own; `untrusted` —
   * a stranger's (a mail attachment), so nothing in them runs (`contentTrust`).
   */
  trust: ContentTrust;
}

/**
 * Whose content a file is: the user's own (anything in a file system, an
 * asset the app made), or a stranger's (`untrusted`) — a reader that could
 * run what a file holds (an HTML page's scripts) runs nothing of an
 * untrusted one.
 */
export type ContentTrust = "own" | "untrusted";

/**
 * What a file READER takes: a file in one of the file systems
 * ({@link FileLocation}), or one an endpoint serves ({@link AssetFile}). The
 * reads (`useFileText`, `useFileBytes`, `useFileStat`, `fileUrl`) take either
 * and a reader never asks which; what needs a file system (a folder, a move,
 * a drag) takes a {@link FileLocation}.
 */
export type FileSource = FileLocation | AssetFile;

/** Whose content `source` is ({@link ContentTrust}): a file system's file is the user's own. */
export function contentTrust(source: FileSource): ContentTrust {
  return source.fs === "asset" ? source.trust : "own";
}

/** A {@link FileLocation} as a question (a live value's query). */
export const FileLocationSchema = z.discriminatedUnion("fs", [
  z.object({ fs: z.literal("computer"), path: z.string() }),
  z.object({ fs: z.literal("browser"), path: z.string() }),
  z.object({
    fs: z.literal("checkout"),
    checkout: z.string(),
    path: z.string(),
    version: z.string().optional(),
  }),
]) satisfies z.ZodType<FileLocation>;

/**
 * The type a file's owner declared for it, normalised (`text/calendar`, no
 * parameters, lower case) — an asset's `contentType`; a file system's file
 * declares none (its name is its type), so `undefined`.
 */
export function declaredContentType(source: FileSource): string | undefined {
  if (source.fs !== "asset") return undefined;
  const type = source.contentType.split(";")[0]!.trim().toLowerCase();
  return type === "" ? undefined : type;
}

/** The location's basename. */
export function locationName(location: FileSource): string {
  return location.path.slice(location.path.lastIndexOf("/") + 1);
}

/**
 * One string that identifies the file a location names — for React keys and
 * for resetting per-file state when the file changes.
 */
export function locationKey(location: FileSource): string {
  switch (location.fs) {
    case "asset":
      return assetKey(location.asset);
    case "computer":
    case "browser":
      return `${location.fs}:${location.path}`;
    case "checkout":
      return `checkout:${location.checkout}:${location.version ?? ""}:${location.path}`;
  }
}

/** Whether two locations name the same file (as {@link locationKey} does). */
export function sameLocation(a: FileSource, b: FileSource): boolean {
  return locationKey(a) === locationKey(b);
}

/**
 * Whether the file system hands a file to the computer's own apps (Open with
 * default app, Reveal in Finder) — only the computer's disk does; a file in
 * the browser's storage or a checkout's version has no file of its own there.
 */
export function opensNatively(
  location: FileSource,
): location is Extract<FileLocation, { fs: "computer" }> {
  return location.fs === "computer";
}
