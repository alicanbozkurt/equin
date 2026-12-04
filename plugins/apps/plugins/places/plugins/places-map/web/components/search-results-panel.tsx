import type { ReactNode } from "react";
import { Fill } from "@plugins/primitives/plugins/css/plugins/fill/web";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import { Part } from "@plugins/primitives/plugins/css/plugins/surface-parts/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import {
  Button,
  controlsGapClassFor,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { IconButton } from "@plugins/primitives/plugins/icon-button/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import { PanelHost } from "./card-frame";

const searchIcon = symbol("search");
const clearIcon = symbol("close");
const backIcon = symbol("arrow-back");

export interface SearchResultsPanelProps {
  /** The query typed in the bar (trimmed, never empty). */
  query: string;
  /** The search results: the universal search panel's body. */
  children: ReactNode;
  /**
   * A card drilled into the panel (a result opened), drawn under the given
   * Back line — or null: the results.
   */
  drill: ((back: ReactNode) => ReactNode) | null;
  /** Back from a drilled card to the results (deselects). */
  onBack: () => void;
  /** Clear the query: the panel goes back to the preset's places. */
  onClear: () => void;
}

/**
 * The side panel while a query is typed: the search's results IN the panel,
 * in place of the preset's places — never a popover that a click on the map
 * dismisses. Opening a result drills its card in, under "← Results for
 * “…”", so Back returns to the results; clearing the query (×, Escape in the
 * bar) brings the list back.
 */
export function SearchResultsPanel({
  query,
  children,
  drill,
  onBack,
  onClear,
}: SearchResultsPanelProps): ReactNode {
  const title = `Results for “${query}”`;
  if (drill !== null) {
    return drill(
      <Button variant="ghost" onClick={onBack}>
        <Icon icon={backIcon} />
        {title}
      </Button>,
    );
  }
  return (
    <PanelHost>
      <Part.Panel
        layout="fill"
        header={
          <Fill>
            <Line className={controlsGapClassFor("sm")}>
              <Icon icon={searchIcon} className="text-muted-foreground" />
              <Fill>
                <Text variant="label">{title}</Text>
              </Fill>
              <IconButton
                icon={clearIcon}
                label="Clear search"
                onClick={onClear}
              />
            </Line>
          </Fill>
        }
      >
        {children}
      </Part.Panel>
    </PanelHost>
  );
}
