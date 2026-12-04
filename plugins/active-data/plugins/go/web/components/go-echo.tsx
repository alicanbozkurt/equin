import { Markdown } from "@plugins/primitives/plugins/markdown/web";
import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { GO_TINT, GoInlineUnit } from "./go-cap";
import { GoItemText } from "./go-item-text";
import { PickedBox } from "./picked-box";
import { parseGoItem } from "../internal/parse-go";

/**
 * A `<go>` in the USER's message — an agent suggestion they accepted, possibly
 * reworded — shown in full in the same tint the reply drew it in. A block
 * region (`<go>` on a line of its own, even around a single picked item) is a
 * card; its `- [x]` lines (the picked items) read as checked boxes.
 * The words are inline markdown, so chips inside still render. The `echo`
 * of the go tag: `form` is where the user's message holds it.
 */
export function GoEcho({
  content,
  form,
}: {
  content: string;
  attrs: Record<string, string>;
  form: "block" | "inline";
}) {
  const text = content.replace(/^\n+|\n+$/g, "");
  if (form === "inline") {
    return (
      <GoInlineUnit>
        <Markdown inline>{text}</Markdown>
      </GoInlineUnit>
    );
  }
  return (
    <span className={cn("block rounded-md px-md py-sm", GO_TINT)}>
      {text.split("\n").map((line, i) => {
        const item = parseGoItem(line);
        const picked = item?.checked ? item : null;
        return (
          <span key={i} className="block">
            {picked ? <PickedBox /> : null}
            {picked ? (
              <GoItemText text={picked.text} />
            ) : (
              <Markdown inline>{line}</Markdown>
            )}
          </span>
        );
      })}
    </span>
  );
}
