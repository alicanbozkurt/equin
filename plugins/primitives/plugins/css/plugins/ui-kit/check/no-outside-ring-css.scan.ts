import type { FileFold } from "@plugins/plugin-meta/plugins/plugin-records/core";
import { judgeCssRings } from "@plugins/primitives/plugins/css/plugins/ui-kit/core";

// ui-kit:no-outside-ring-css's per-file work as a fold kept along the
// directory tree (`defineFoldCheck`): each stylesheet judged on its own bytes,
// so a pass after an edit reads only the edited files. Its records are keyed
// by this module's closure (the classifier included), so an edit to the
// classifier re-folds every file.

/** One finding in a stylesheet: an unvouched outside ring, or a bad marker. */
export interface OutsideRingSite {
  path: string;
  line: number;
  text: string;
}

export const outsideRingCssFold: FileFold<null, OutsideRingSite[]> = {
  url: import.meta.url,
  scan(raw, rel) {
    if (!/box-shadow|outline|@apply|outside-ring:/.test(raw)) return [];
    const lineAt = (index: number) => raw.slice(0, index).split("\n").length;
    const verdict = judgeCssRings(raw);
    return [
      ...verdict.unvouched.map((r) => ({ index: r.index, text: r.text })),
      ...verdict.stale.map((index) => ({
        index,
        text: "an `outside-ring:` marker with no outside ring on the declaration right after it — delete it",
      })),
      ...verdict.noReason.map((index) => ({
        index,
        text: "an `outside-ring:` marker that does not say why nothing clips the ring",
      })),
    ]
      .sort((a, b) => a.index - b.index)
      .map((s) => ({ path: rel, line: lineAt(s.index), text: s.text }));
  },
  combine: (parts) => parts.flat(),
};
