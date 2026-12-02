/**
 * The rows whose actions open by a long-press, on touch. Each folded cluster
 * joins its row (the `rowActionsAnchor` element). ONE document listener reads
 * every `contextmenu` (a finger's long-press — gestures turns a held finger
 * into one — or a right-click) once it has gone through every handler in the
 * page: React's root listener runs before the document's, so a row's own menu
 * or selection mode (multi-select's `useTouchSelection`, which takes the
 * long-press with `preventDefault`) always comes first, and the row's actions
 * open only for a long-press nobody else took.
 *
 * A row may hold several clusters (a prototype option row's link and spread,
 * each its own cluster so one rests while the other hovers). They make ONE
 * menu: the first to join leads — its popover opens — and every other one
 * draws its buttons into the leader's menu (`guests`). A long-press never
 * reaches one cluster of a row and leaves another unreachable.
 *
 * One listener for every row, not one per row: a list mounts hundreds. On
 * the document, not the window: gestures reads whether a long-press was taken
 * as it reaches the document — past it, an active touch drag (dnd-kit's
 * window listener) cancels every `contextmenu`, taken or not.
 */

/** The anchor's group class as a selector (`/` escaped), for finding the row a
 *  cluster belongs to. Spelled literally: jsdom has no `CSS.escape`. */
export const ANCHOR_SELECTOR = ".group\\/row-actions";

/** In text entry, which keeps the browser's long-press (selecting, the
 *  caret): a field, or an editable region unless its nearest
 *  `contenteditable` is "false" (an editor's chip) — gestures' reading. */
function inTextEntry(el: Element): boolean {
  if (el.closest("input, textarea, select") !== null) return true;
  const host = el.closest("[contenteditable]");
  return host !== null && host.getAttribute("contenteditable") !== "false";
}

/** One cluster on a row. */
export interface RowMenuMember {
  /** Opens the row's menu (called on the leader only). */
  readonly open: () => void;
}

/** What a member reads of its row: whether it leads, and — for a guest —
 *  where the leader's menu takes its buttons (`null` until it exists). */
export interface RowMenuRole {
  readonly leads: boolean;
  readonly guests: HTMLElement | null;
}

interface RowMenu {
  members: RowMenuMember[];
  /** The leader's slot for the other clusters' buttons. */
  guests: HTMLElement | null;
  listeners: Set<() => void>;
}

const rows = new Map<Element, RowMenu>();

function notify(row: RowMenu): void {
  for (const listener of [...row.listeners]) listener();
}

function onContextMenu(e: MouseEvent): void {
  if (e.defaultPrevented) return;
  const target = e.target;
  if (!(target instanceof Element) || inTextEntry(target)) return;
  // The innermost row with a menu: a row nested in another's (a card's
  // inner list) opens its own.
  let anchor = target.closest(ANCHOR_SELECTOR);
  while (anchor !== null) {
    const leader = rows.get(anchor)?.members[0];
    if (leader !== undefined) {
      // Taken: the gestures primitive eats the release's click (and its
      // mouse events) and the browser's own long-press menu.
      e.preventDefault();
      leader.open();
      return;
    }
    anchor = anchor.parentElement?.closest(ANCHOR_SELECTOR) ?? null;
  }
}

/** Join `anchor`'s menu. Returns the leave. */
export function joinRowMenu(
  anchor: Element,
  member: RowMenuMember,
): () => void {
  if (rows.size === 0) document.addEventListener("contextmenu", onContextMenu);
  let row = rows.get(anchor);
  if (row === undefined) {
    row = { members: [], guests: null, listeners: new Set() };
    rows.set(anchor, row);
  }
  const joined = row;
  joined.members.push(member);
  notify(joined);
  return () => {
    const at = joined.members.indexOf(member);
    if (at >= 0) joined.members.splice(at, 1);
    // A new leader draws a slot of its own.
    if (at === 0) joined.guests = null;
    if (joined.members.length === 0 && rows.get(anchor) === joined)
      rows.delete(anchor);
    if (rows.size === 0)
      document.removeEventListener("contextmenu", onContextMenu);
    notify(joined);
  };
}

/** The leader's slot for its guests' buttons (`null` when it unmounts). */
export function setRowMenuGuests(
  anchor: Element,
  member: RowMenuMember,
  slot: HTMLElement | null,
): void {
  const row = rows.get(anchor);
  if (row === undefined || row.members[0] !== member || row.guests === slot)
    return;
  row.guests = slot;
  notify(row);
}

/** `member`'s role on `anchor`'s row (a fresh object only on a change). */
export function rowMenuRole(
  anchor: Element | null,
  member: RowMenuMember,
): RowMenuRole {
  const row = anchor === null ? undefined : rows.get(anchor);
  const leads = row === undefined || row.members[0] === member;
  const guests = leads ? null : (row?.guests ?? null);
  return roleOf(leads, guests);
}

const LEADS: RowMenuRole = { leads: true, guests: null };
const roles = new WeakMap<HTMLElement, RowMenuRole>();
const NO_SLOT: RowMenuRole = { leads: false, guests: null };
function roleOf(leads: boolean, guests: HTMLElement | null): RowMenuRole {
  if (leads) return LEADS;
  if (guests === null) return NO_SLOT;
  let role = roles.get(guests);
  if (role === undefined) {
    role = { leads: false, guests };
    roles.set(guests, role);
  }
  return role;
}

/** Subscribe to `anchor`'s row (its members or guest slot changing). */
export function subscribeRowMenu(
  anchor: Element | null,
  listener: () => void,
): () => void {
  const row = anchor === null ? undefined : rows.get(anchor);
  if (row === undefined) return () => {};
  row.listeners.add(listener);
  return () => row.listeners.delete(listener);
}
