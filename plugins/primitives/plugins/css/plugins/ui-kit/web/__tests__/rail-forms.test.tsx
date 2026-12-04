import { describe, it, expect, afterEach } from "vitest";
import { useState } from "react";
import { cleanup, render } from "@testing-library/react";
import {
  railCellProps,
  railSpaceProps,
  useRailForms,
} from "../components/sidebar-rail-cell";

afterEach(cleanup);

/** A rail whose boxes `useRailForms` sorts, as the app sidebar's does. */
function Rail({ children }: { children: React.ReactNode }) {
  const [rail, setRail] = useState<HTMLDivElement | null>(null);
  useRailForms(rail);
  return (
    <div ref={setRail} data-testid="rail">
      {children}
    </div>
  );
}

describe("useRailForms", () => {
  it("a rail-only mark beside a full form: its box holds, the full form is off", () => {
    // Loading's rail form: a hidden cell (drawn by the rail's cell rule
    // alone) beside the words or skeleton.
    const { getByTestId } = render(
      <Rail>
        <div data-testid="region">
          <span aria-hidden {...railCellProps} className="hidden">
            <svg />
          </span>
          <div data-testid="full">
            <span>Loading…</span>
          </div>
        </div>
      </Rail>,
    );
    expect(getByTestId("region").hasAttribute("data-rail-holds")).toBe(true);
    expect(getByTestId("full").hasAttribute("data-rail-off")).toBe(true);
  });

  it("a region with no cell yet but a paging sentinel stays laid out", () => {
    // A section whose rows are not read yet holds only its footer's
    // sentinel: laid out (a holder), so it can come into view and read.
    const { getByTestId } = render(
      <Rail>
        <div data-testid="section">
          <div data-testid="head">Section</div>
          <div data-testid="body">
            <div data-testid="sentinel" {...railSpaceProps} />
          </div>
        </div>
      </Rail>,
    );
    expect(getByTestId("section").hasAttribute("data-rail-holds")).toBe(true);
    expect(getByTestId("body").hasAttribute("data-rail-holds")).toBe(true);
    expect(getByTestId("head").hasAttribute("data-rail-off")).toBe(true);
    expect(getByTestId("sentinel").hasAttribute("data-rail-off")).toBe(false);
  });

  it("a region with neither a cell nor a space is off", () => {
    const { getByTestId } = render(
      <Rail>
        <div data-testid="empty">
          <span>Nothing here</span>
        </div>
        <span {...railCellProps}>x</span>
      </Rail>,
    );
    expect(getByTestId("empty").hasAttribute("data-rail-off")).toBe(true);
  });
});
