// A list growing by a page enrolls that page, not every row again: a
// transcript loading its history (rows landing ABOVE the ones drawn) re-resolved
// every row's element on each landing — a querySelector per row per page, the
// O(rows²) that made a long turn's later pages cost 200–400 ms each
// (report-1796148662-i3guq8, 2026-12-01).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { useCallback } from "react";
import { useActiveInView } from "../internal/use-active-in-view";

class FakeIntersectionObserver {
  static live: FakeIntersectionObserver | null = null;
  observed: Element[] = [];
  constructor(public cb: IntersectionObserverCallback) {
    FakeIntersectionObserver.live = this;
  }
  observe(el: Element): void {
    this.observed.push(el);
  }
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
  show(target: Element): void {
    const entry = {
      target,
      isIntersecting: true,
    } as unknown as IntersectionObserverEntry;
    act(() => this.cb([entry], this as unknown as IntersectionObserver));
  }
}

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  FakeIntersectionObserver.live = null;
});

let resolved: string[] = [];

function List({ ids }: { ids: string[] }) {
  const resolve = useCallback((id: string) => {
    resolved.push(id);
    return document.querySelector(`[data-row="${id}"]`);
  }, []);
  const answer = useActiveInView(ids, resolve, { position: "furthest-read" });
  return (
    <div style={{ overflowY: "auto" }}>
      <output>{answer ?? "none"}</output>
      {ids.map((id) => (
        <div key={id} data-row={id} />
      ))}
    </div>
  );
}

const keys = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => `row-${from + i}`);

describe("useActiveInView enrollment", () => {
  it("resolves only the rows a landing brought, older rows landing above", () => {
    resolved = [];
    const { rerender } = render(<List ids={keys(50, 100)} />);
    expect(new Set(resolved)).toEqual(new Set(keys(50, 100)));
    resolved = [];
    rerender(<List ids={keys(0, 100)} />);
    // The first-element probe for the root is not repeated: the watcher stands.
    expect(new Set(resolved)).toEqual(new Set(keys(0, 50)));
    expect(FakeIntersectionObserver.live!.observed).toHaveLength(100);
  });

  it("resolves an id again once its element was replaced", () => {
    resolved = [];
    const { rerender } = render(<List ids={["a", "b"]} />);
    rerender(<List ids={["b"]} />);
    resolved = [];
    // `a` comes back as a new element: its old one left the document.
    rerender(<List ids={["a", "b"]} />);
    expect(resolved).toEqual(["a"]);
    const io = FakeIntersectionObserver.live!;
    io.show(io.observed.at(-1)!);
    expect(screen.getByRole("status").textContent).toBe("a");
  });
});
