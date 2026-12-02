import type { CSSProperties } from "react";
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
