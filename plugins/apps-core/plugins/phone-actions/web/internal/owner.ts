import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { IconRef } from "@plugins/ui/plugins/icons/core";

/**
 * Which tab set draws the page's one phone action button.
 *
 * Every tab set that mounts the `Apps.Overlay` contributions (the page's
 * layout, each `AppEmbed`) is a candidate: it claims the button while its
 * overlay is mounted on a phone. The outermost claim draws it — the fewest
 * enclosing tab sets (`TabsApi.depth`), the earliest claim among equals — so
 * an embed inside a page that draws the button defers to it, an embed on a
 * page that draws none (the website's `/demo`) draws it itself, and two
 * candidates never both draw.
 *
 * Page-global by design: one button per page, whichever plugin scopes render
 * the candidates (a demo's scope runs the same module).
 */
const claims = new Map<string, number>();
const listeners = new Set<() => void>();

/** The claim that draws the button: the shallowest, the earliest among equals. */
function ownerOf(): string | null {
  let owner: string | null = null;
  let best = Infinity;
  // Map order is claim order: a later claim wins only by being shallower.
  for (const [id, depth] of claims) {
    if (depth < best) {
      best = depth;
      owner = id;
    }
  }
  return owner;
}

function changed(): void {
  for (const l of listeners) l();
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/**
 * Claim the button for tab set `id` at `depth` while mounted (`id` null:
 * no claim), and answer whether this claim is the one that draws it.
 */
export function usePhoneButtonOwner(id: string | null, depth: number): boolean {
  useEffect(() => {
    if (id === null) return;
    if (claims.has(id))
      throw new Error(
        `phone-actions: tab set "${id}" claimed the phone action button twice — it mounts its Apps.Overlay contributions once.`,
      );
    claims.set(id, depth);
    changed();
    return () => {
      claims.delete(id);
      changed();
    };
  }, [id, depth]);
  const current = useSyncExternalStore(subscribe, ownerOf, () => null);
  return id !== null && current === id;
}

/**
 * A bubble a tab set that does NOT draw the button offers on the one that
 * does: an embed's own `perTabSet` action (its Apps), labelled with the
 * embed's name ("Demo Apps"). The offering tab set draws its sheet in its own
 * tree — so the grid switches ITS apps — and the drawing button only places
 * the bubble, after its own action of the same id.
 */
export interface NestedOffer {
  /** Unique on the page: the offering tab set's id and the action's. */
  key: string;
  /** The id of the action it is the embed's own of: placed after it. */
  actionId: string;
  label: string;
  icon: IconRef;
  /** Open the offer's sheet (drawn by the offering tab set). */
  open: () => void;
}

const offers = new Map<string, readonly NestedOffer[]>();
const NO_OFFERS: readonly NestedOffer[] = [];
/** The tab sets with a phone sheet open (the drawing one's own, or an offered
 *  one): one at a time — a sheet opening closes the others. */
const openSheets = new Set<string>();
/** Each offered list's identity, so a replaced list is a changed snapshot. */
const listIds = new WeakMap<readonly NestedOffer[], string>();

/** The offered lists' identities as a string: a list replaced (even by an
 *  equal one) is a new snapshot, so no reader keeps a stale offer. */
function offersKey(): string {
  return [...offers.values()].map((list) => listIds.get(list)).join(",");
}

/**
 * Offer tab set `id`'s bubbles on the button while mounted (memoize
 * `list`: a new one replaces the offer).
 */
export function useOfferNested(id: string, list: readonly NestedOffer[]): void {
  useEffect(() => {
    if (list.length === 0) return;
    listIds.set(list, crypto.randomUUID());
    offers.set(id, list);
    changed();
    return () => {
      offers.delete(id);
      changed();
    };
  }, [id, list]);
}

/** Every bubble the other tab sets offer, in the order they offered. */
export function useNestedOffers(): readonly NestedOffer[] {
  const key = useSyncExternalStore(subscribe, offersKey, () => "");
  // Read again when the key moves: the lists behind it are the ones it spells.
  return useMemo(
    () => (key === "" ? NO_OFFERS : [...offers.values()].flat()),
    [key],
  );
}

/** Say whether tab set `id` has a phone sheet open, while mounted. */
export function useSheetOpen(id: string, open: boolean): void {
  useEffect(() => {
    if (!open) return;
    openSheets.add(id);
    changed();
    return () => {
      openSheets.delete(id);
      changed();
    };
  }, [id, open]);
}

/** Whether a tab set other than `id` has a phone sheet open. */
export function useOtherSheetOpen(id: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => [...openSheets].some((open) => open !== id),
    () => false,
  );
}

/**
 * The drawing button's element, where an offered sheet hands focus back when
 * it closes (the offering tab set draws the sheet, not the button).
 */
export const drawnButton: { current: HTMLElement | null } = { current: null };
