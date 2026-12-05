/**
 * The DOM attributes chrome regions are marked with, shared by the page
 * (`defineChromeRegion`'s stamp, the region hosts) and the phone audit's
 * parity pass, which reads them.
 */

/** On each chrome action's box: `<region slot id>:<action id>`. */
export const CHROME_ACTION_ATTR = "data-chrome-action";
/**
 * On each chrome action's box: where a phone puts it — `row` (its region's
 * sheet), `fan`, `promoted` or `own-action`.
 */
export const CHROME_PHONE_ATTR = "data-chrome-phone";
/**
 * On a desktop host's box that holds chrome actions (a line of the launcher
 * popover, the collapsed bar's chips): every control inside it must be a
 * chrome action's, or the phone has no way to it.
 */
export const CHROME_HOST_ATTR = "data-chrome-host";
/**
 * On a part of a chrome host that is not an action of the frame but of what
 * it hosts (the launcher grid's own search) — its value says what it is.
 * The parity pass leaves it out.
 */
export const CHROME_PART_ATTR = "data-chrome-part";
