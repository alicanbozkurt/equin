import type { CSSProperties } from "react";
import type { PinnedFoldProps } from "@plugins/primitives/plugins/collapsible/web";
import {
  DATA_VIEW_HEADER_OFFSET_VAR,
  DATA_VIEW_SECTION_OFFSET_VAR,
} from "@plugins/primitives/plugins/data-view/core";

/**
 * Where an open row pins (an open detail's row, an open fold row): under its
 * section's sticky header (the section body's `--dv-section-offset`), else
 * under the toolbar (`--dv-header-offset`).
 */
export const OPEN_ROW_TOP: CSSProperties = {
  top: `var(${DATA_VIEW_SECTION_OFFSET_VAR}, var(${DATA_VIEW_HEADER_OFFSET_VAR}, 0px))`,
};

/** How an open row pins over what it folds (`PinnedFold`'s `pin`): masked,
 *  on the raised layer, at {@link OPEN_ROW_TOP}. */
export const OPEN_ROW_PIN: PinnedFoldProps["pin"] = {
  mask: true,
  layer: "raised",
  style: OPEN_ROW_TOP,
};
