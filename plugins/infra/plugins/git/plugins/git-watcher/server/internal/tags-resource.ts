import { serveValue } from "@plugins/network/plugins/live/server";
import { gitTags } from "../../core";
import { readTagsDigest } from "./tags-digest";

/**
 * Notified by the ref watcher (./watcher.ts) only when the tag listing moved:
 * a `refs/tags/` entry or `packed-refs` changing is a signal it re-reads the
 * digest on, never a change by itself.
 */
export const gitTagsServed = serveValue(gitTags, {
  source: "external",
  changes: "notified",
  loader: async () => ({ digest: await readTagsDigest() }),
});
