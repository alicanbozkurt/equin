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
 * Open the Improve popover and insert `text` into the draft, preserving anything
 * already drafted. Fire-and-forget setter; each call is its own request, so
 * inserting the same snippet twice inserts it twice.
 */
export function insertIntoWishDraft(text: string): void {
  state = { open: true, insert: draftInsert(text) };
  emit();
}

/**
 * Open the Improve popover. `seed` is a suggested first request: it fills the
 * draft only when nothing is drafted yet, so work in progress is never mixed
 * with it (the onboarding tour's "Try it").
 */
export function openWish({ seed }: { seed?: string } = {}): void {
  state = {
    open: true,
    insert: seed === undefined ? state.insert : draftSeed(seed),
  };
  emit();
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

/** Controlled `onOpenChange` handler: opening keeps the pending insert, closing clears it. */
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
