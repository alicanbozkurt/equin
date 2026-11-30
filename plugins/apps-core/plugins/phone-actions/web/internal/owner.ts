import { useEffect, useSyncExternalStore } from "react";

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
