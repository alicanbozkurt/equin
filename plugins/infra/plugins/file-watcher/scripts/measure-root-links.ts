// What a children watch of `/` hears, against what its symlink entries'
// targets see: the Files app's watch of `/` holds /var, /tmp and /etc (links
// to /private/…). Before the parcel-addon opened entries as the link
// (O_SYMLINK), each target's entry changes fired the link's entry
// (report-1795708200-s5gx10). Watches both for `--seconds` (default 60) and
// prints the counts.
//
//   ./equin run plugins/infra/plugins/file-watcher/scripts/measure-root-links.ts [--seconds 60]
import { createFileWatcher } from "../shared/engine";
import type { FileChangeEvent } from "../shared/registry";

const i = process.argv.indexOf("--seconds");
const seconds = i > 0 ? Number(process.argv[i + 1]) : 60;

const root: FileChangeEvent[] = [];
const targets: FileChangeEvent[] = [];
const watches = await Promise.all([
  createFileWatcher({
    dirs: ["/"],
    depth: "children",
    debounceMs: 0,
    onChange: (b) => void root.push(...b),
  }),
  ...["/private/var", "/private/tmp", "/private/etc"].map((dir) =>
    createFileWatcher({
      dirs: [dir],
      depth: "children",
      debounceMs: 0,
      onChange: (b) => void targets.push(...b),
    }),
  ),
]);
await Bun.sleep(seconds * 1000);
await Promise.all(watches.map((w) => w.stop()));
const links = root.filter((e) => ["/var", "/tmp", "/etc"].includes(e.path));
console.log(
  JSON.stringify(
    {
      seconds,
      rootEvents: root.length,
      rootEventsOnLinks: links.length,
      targetEntryEvents: targets.length,
      targetSample: targets.slice(0, 8).map((e) => `${e.type} ${e.path}`),
      rootSample: root.slice(0, 8).map((e) => `${e.type} ${e.path}`),
    },
    null,
    2,
  ),
);
process.exit(0);
