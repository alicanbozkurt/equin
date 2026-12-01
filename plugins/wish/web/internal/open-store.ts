import { useSyncExternalStore } from "react";
import type { PhoneActionOpenState } from "@plugins/apps-core/plugins/phone-actions/web";
import {
  draftInsert,
  draftSeed,
  type TaskDraftInsert,
} from "@plugins/tasks/plugins/task-draft-form/web";

/**
 * Module-level store owning the Wish draft's open state + pending insertion —
 * and which of the surfaces that draw it shows it: the toolbar popover
 * (`WishButton`, in the global action bar) or the phone action button's Wish
 * sheet (`WishSheet`, through `wishOpenState`). A laptop testing the phone
 * layout draws both (the floating bar stays beside the phone button), so the
 * draft is open in ONE of them — the one the user opened it from, or for an
 * outside open (`openWish` / `insertIntoWishDraft`: the element picker, the
 * tour) the popover when it is drawn, else the sheet. Callers never need to
 * know which.
 *
 * Replaces the former `Improve.OpenWithText` command: cross-plugin callers invoke
 * the plain exported `insertIntoWishDraft(text)` setter, and each surface
 * renders the draft as controlled state read via `useWishSurface`. The store is
 * the single source of truth — no local `useState`/effect in the button — so
 * there is no setState-in-effect.
 *
 * What travels is an *insertion request*, not seed text: every caller is attaching
 * something (a picked UI element, a drawn screenshot) to whatever the user has
 * already drafted, which the draft's insert funnel adds at the caret. A plain
 * text value used to mean "replace the head card", which silently destroyed a
 * draft in progress.
 *
 * The snapshot is a stable object ref (a fresh object only on a real state change), so
 * `useSyncExternalStore` never loops — mirrors the composition/imperative-dialog stores.
 */

/** A surface that draws the Wish draft. */
export type WishSurface = "popover" | "sheet";

/** An outside open goes to the first of these that is drawn. */
const OUTSIDE_OPEN_ORDER: readonly WishSurface[] = ["popover", "sheet"];

type WishOpenState =
  | { open: false; insert: undefined }
  | { open: true; on: WishSurface; insert: TaskDraftInsert | undefined };

const CLOSED: WishOpenState = { open: false, insert: undefined };

// eslint-disable-next-line scoped-store/no-module-mutable-store -- one Wish draft per page: the global action bar mounts its button once (its two hosts are mutually exclusive) and the phone action button its sheet once, the store says which of the two shows the draft, and every caller targets that one draft
let state: WishOpenState = CLOSED;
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
 * How many of each surface draw the Wish draft whenever it is open there. The
 * draft is open only on a surface that does: an outside open with none is
 * refused, and the last one of the surface showing it leaving hands it to the
 * other surface, or closes it. So an open can never wait unseen and pop up
 * later, in another app.
 */
const presenters: Record<WishSurface, number> = { popover: 0, sheet: 0 };

const drawnSurface = (): WishSurface | undefined =>
  OUTSIDE_OPEN_ORDER.find((surface) => presenters[surface] > 0);

/**
 * `surface` draws the Wish draft whenever it is open there, from now until
 * the returned release. When the last one of the surface showing the draft is
 * released, the draft moves to the other surface if it is drawn, else closes —
 * after the current commit, so a surface handing over to another (the popover
 * replacing the phone sheet as a tablet's window widens past 768px) keeps it
 * open.
 */
export function presentWish(surface: WishSurface): () => void {
  presenters[surface] += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    presenters[surface] -= 1;
    if (presenters[surface] > 0) return;
    queueMicrotask(() => {
      if (!state.open || presenters[state.on] > 0) return;
      const next = drawnSurface();
      state = next === undefined ? CLOSED : { ...state, on: next };
      emit();
    });
  };
}

/** Open the draft from outside: where it is open, else the surface an
 *  outside open prefers. */
function openFromOutside(
  insert: (was: TaskDraftInsert | undefined) => TaskDraftInsert | undefined,
): WishOpenResult {
  const on = state.open ? state.on : drawnSurface();
  if (on === undefined) return "not-drawn";
  state = { open: true, on, insert: insert(state.insert) };
  emit();
  return "opened";
}

/**
 * Open the Wish draft and insert `text` into it, preserving anything already
 * drafted. Fire-and-forget setter; each call is its own request, so inserting
 * the same snippet twice inserts it twice. `not-drawn` when no surface draws
 * the draft here (nothing opened, nothing inserted).
 */
export function insertIntoWishDraft(text: string): WishOpenResult {
  return openFromOutside(() => draftInsert(text));
}

/**
 * Open the Wish draft. `seed` is a suggested first request: it fills the
 * draft only when nothing is drafted yet, so work in progress is never mixed
 * with it (the onboarding tour's "Try it"). `not-drawn` when no surface draws
 * the draft here.
 */
export function openWish({ seed }: { seed?: string } = {}): WishOpenResult {
  return openFromOutside((was) => (seed === undefined ? was : draftSeed(seed)));
}

/**
 * The draft took insertion request `id`: drop it, so no other surface (the
 * popover after a rotation past the phone width) and no remount of the one
 * that took it applies it again. Applying is once per page, not per
 * component.
 */
export function takeWishInsert(id: number): void {
  if (state.insert?.id !== id) return;
  state = { ...state, insert: undefined };
  emit();
}

/**
 * Controlled `onOpenChange` handler of surface `surface`: opening shows the
 * draft there (keeping the pending insert), closing closes it — only when it
 * is open there, so a surface not showing it cannot close it under the other.
 * Called by the surface itself (its trigger, its bubble), so it is drawn by
 * the open it asks for.
 */
export function setWishOpen(surface: WishSurface, open: boolean): void {
  if (open) {
    if (state.open && state.on === surface) return;
    state = { open: true, on: surface, insert: state.insert };
  } else {
    if (!state.open || state.on !== surface) return;
    state = CLOSED;
  }
  emit();
}

/** `useSyncExternalStore` subscribe. */
function subscribeWishOpen(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const isOpenOn = (surface: WishSurface): boolean =>
  state.open && state.on === surface;

/**
 * The store as the phone action button reads it (`PhoneActions.Action`
 * `open`): the Wish sheet is open while the Wish draft is open there, so
 * `openWish()` and `insertIntoWishDraft()` open it on a phone.
 */
export const wishOpenState: PhoneActionOpenState = {
  subscribe: subscribeWishOpen,
  isOpen: () => isOpenOn("sheet"),
  setOpen: (open) => setWishOpen("sheet", open),
  present: () => presentWish("sheet"),
};

/** `useSyncExternalStore` snapshot — the current state (stable ref between changes). */
function getWishOpenState(): WishOpenState {
  return state;
}

/**
 * Surface `surface`'s view of the draft — open while the draft is open there,
 * and the insertion pending for it — re-rendering on change. A static render
 * reads the store as it stands (closed, unless something opened it): it is
 * never hydrated, so there is no client value to match.
 */
export function useWishSurface(surface: WishSurface): {
  open: boolean;
  insert: TaskDraftInsert | undefined;
} {
  const snapshot = useSyncExternalStore(
    subscribeWishOpen,
    getWishOpenState,
    getWishOpenState,
  );
  return snapshot.open && snapshot.on === surface
    ? { open: true, insert: snapshot.insert }
    : { open: false, insert: undefined };
}
