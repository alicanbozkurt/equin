import { useSyncExternalStore } from "react";
import type { PhoneActionOpenState } from "@plugins/apps-core/plugins/phone-actions/web";
import {
  draftInsert,
  draftSeed,
  type TaskDraftInsert,
} from "@plugins/tasks/plugins/task-draft-form/web";

/**
 * Module-level store owning the Wish draft's open state + pending insertion —
 * whichever surface the page draws for it: the toolbar popover (`WishButton`)
 * on a wider window, the phone action button's Wish sheet (`WishSheet`, through
 * `wishOpenState`) on a phone. Only one of them is drawn at a time (on a phone
 * the global action bar draws no host), so `openWish` / `insertIntoWishDraft`
 * open the one the user sees and never need to know which.
 *
 * Replaces the former `Improve.OpenWithText` command: cross-plugin callers invoke
 * the plain exported `insertIntoWishDraft(text)` setter, and the single always-mounted
 * `WishButton` (`ActionBar.Item` — the global action bar mounts its two locations
 * mutually-exclusively, so it is never double-mounted) renders the popover as
 * controlled state read via `useSyncExternalStore`. The store is the single source of
 * truth — no local `useState`/effect in the button — so there is no setState-in-effect.
 *
 * What travels is an *insertion request*, not seed text: every caller is attaching
 * something (a picked UI element, a drawn screenshot) to whatever the user has
 * already drafted, which the popover's insert funnel adds at the caret. A plain
 * text value used to mean "replace the head card", which silently destroyed a
 * draft in progress.
 *
 * The snapshot is a stable object ref (a fresh object only on a real state change), so
 * `useSyncExternalStore` never loops — mirrors the composition/imperative-dialog stores.
 */
interface WishOpenState {
  open: boolean;
  insert: TaskDraftInsert | undefined;
}

// eslint-disable-next-line scoped-store/no-module-mutable-store -- one Wish draft per page: the global action bar mounts its button once (its two hosts are mutually exclusive, and neither draws on a phone, where the one phone action button draws the Wish sheet instead), and every caller targets that one draft
let state: WishOpenState = { open: false, insert: undefined };
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

/**
 * What an outside open answers: `opened`, or `not-drawn` — no surface that
 * draws the Wish draft is on the page (a phone button that is hidden, or
 * `held` for a child's app), so nothing was opened and nothing is kept for
 * later.
 */
export type WishOpenResult = "opened" | "not-drawn";

/**
 * How many surfaces draw the Wish draft whenever it is open — the toolbar
 * popover (`WishButton`), the phone action button's Wish sheet (through
 * `wishOpenState.present`). The draft is open only while one does: an
 * outside open with none is refused, and the last one leaving closes it. So
 * an open can never wait unseen and pop up later, in another app.
 */
let presenters = 0;

/**
 * A surface that draws the Wish draft whenever it is open, from now until the
 * returned release. Released last, the draft closes — after the current
 * commit, so a surface handing over to another (the popover replacing the
 * phone sheet as the window widens past 768px) keeps it open.
 */
export function presentWish(): () => void {
  presenters += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    presenters -= 1;
    if (presenters > 0) return;
    queueMicrotask(() => {
      if (presenters === 0) setWishOpen(false);
    });
  };
}

/**
 * Open the Wish draft and insert `text` into it, preserving anything already
 * drafted. Fire-and-forget setter; each call is its own request, so inserting
 * the same snippet twice inserts it twice. `not-drawn` when no surface draws
 * the draft here (nothing opened, nothing inserted).
 */
export function insertIntoWishDraft(text: string): WishOpenResult {
  if (presenters === 0) return "not-drawn";
  state = { open: true, insert: draftInsert(text) };
  emit();
  return "opened";
}

/**
 * Open the Wish draft. `seed` is a suggested first request: it fills the
 * draft only when nothing is drafted yet, so work in progress is never mixed
 * with it (the onboarding tour's "Try it"). `not-drawn` when no surface draws
 * the draft here.
 */
export function openWish({ seed }: { seed?: string } = {}): WishOpenResult {
  if (presenters === 0) return "not-drawn";
  state = {
    open: true,
    insert: seed === undefined ? state.insert : draftSeed(seed),
  };
  emit();
  return "opened";
}

/**
 * The draft took insertion request `id`: drop it, so no other surface (the
 * popover after a rotation past the phone width) and no remount of the one
 * that took it applies it again. Applying is once per page, not per
 * component.
 */
export function takeWishInsert(id: number): void {
  if (state.insert?.id !== id) return;
  state = { open: state.open, insert: undefined };
  emit();
}

/**
 * Controlled `onOpenChange` handler of a surface drawing the draft: opening
 * keeps the pending insert, closing clears it. Called by the surface itself
 * (its trigger, its bubble), so it is drawn by the open it asks for.
 */
export function setWishOpen(open: boolean): void {
  if (open === state.open) return;
  state = open
    ? { open: true, insert: state.insert }
    : { open: false, insert: undefined };
  emit();
}

/** `useSyncExternalStore` subscribe. */
function subscribeWishOpen(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The store as the phone action button reads it (`PhoneActions.Action`
 * `open`): the Wish sheet is open while the Wish draft is, so `openWish()`
 * and `insertIntoWishDraft()` open it on a phone.
 */
export const wishOpenState: PhoneActionOpenState = {
  subscribe: subscribeWishOpen,
  isOpen: () => state.open,
  setOpen: setWishOpen,
  present: presentWish,
};

/** `useSyncExternalStore` snapshot — the current open state (stable ref between changes). */
function getWishOpenState(): WishOpenState {
  return state;
}

/**
 * The popover's open state and pending insertion, re-rendering on change. A
 * static render reads the store as it stands (closed, unless something opened
 * it): it is never hydrated, so there is no client value to match.
 */
export function useWishOpenState(): WishOpenState {
  return useSyncExternalStore(
    subscribeWishOpen,
    getWishOpenState,
    getWishOpenState,
  );
}
