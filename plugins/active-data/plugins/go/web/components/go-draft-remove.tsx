import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { Placed } from "@plugins/primitives/plugins/css/plugins/coords/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { $removeGoRegion } from "../internal/go-regions";
import { useClosesBox } from "../internal/go-boxes";
import { GoCap, GoRailCap, removeIcon } from "./go-cap";

/** Width of a draft box's rail — the `w-7` strip its lines draw. */
const RAIL_WIDTH = 28;

/**
 * The ✕ a `<go>` region wears in the draft, drawn by its close marker; it drops
 * the whole suggestion. One line closes like the reply's `[text | ▶]`, as a
 * cap; a multi-line region's box (drawn by its lines, `GoRegionPlugin`) ends
 * its rail with the ✕, on the box's last line — placed against that line, so
 * it moves with it.
 */
export function GoDraftRemove({ closeKey }: { closeKey: string }) {
  const [editor] = useLexicalComposerContext();
  const box = useClosesBox(editor, closeKey);
  const remove = () => editor.update(() => $removeGoRegion(closeKey));
  if (!box) {
    return (
      <GoCap
        icon={removeIcon}
        label="Remove the suggestion"
        onAction={remove}
      />
    );
  }
  return (
    <Placed
      as="span"
      x={{ end: 0, size: RAIL_WIDTH }}
      y="fill"
      className="border-l border-foreground/10"
    >
      <Stack as="span" gap="none" className="size-full">
        <GoRailCap
          icon={removeIcon}
          label="Remove the suggestion"
          onAction={remove}
        />
      </Stack>
    </Placed>
  );
}
