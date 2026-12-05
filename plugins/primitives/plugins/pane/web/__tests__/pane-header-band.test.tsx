import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

import type { LoadedPlugin } from "@plugins/framework/plugins/web-sdk/core";
import {
  Pane,
  PaneEndControls,
  PaneHeaderBand,
  PaneHeaderBandLine,
  PaneLeadControls,
  type PaneStore,
} from "@plugins/primitives/plugins/pane/web";
import { defineApp, defineRoute } from "@plugins/primitives/plugins/pane/core";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { paneHeaderContributions } from "../header-slot";
import { PaneLayoutContext } from "../maximize-context";
import { SurfaceChromeContext } from "../surface-chrome-context";
import { Pane as PaneSlots } from "../slots";
import { createTestSurfaceStore, TestSurface } from "../testing";

// A pane drawing its own header band (Mail's reader, Sonata's song peek) keeps
// the floating action bar off its end controls the way PaneChrome's row does:
// the band reserves the bar's room at the surface's top-right corner and
// nowhere else, and its end controls cannot be drawn outside such a band —
// nor in one with no lead, whose Back is the way out of a pane drawn alone.

const panePlugin = {
  id: "primitives.pane",
  description: "pane",
  contributions: paneHeaderContributions,
  slots: PaneSlots,
} as unknown as LoadedPlugin;

const app = defineApp({
  id: "band",
  name: "Band",
  basePath: "/band",
  icon: symbol("science"),
});
const pane = Pane.define({
  route: defineRoute({ id: "band-pane", segment: "" }),
  app,
  appIndex: true,
  component: () => null,
  title: "Band",
});
const hostPlugin = {
  id: "band.host",
  description: "host",
  contributions: [Pane.Register({ pane })],
  slots: { pane },
} as unknown as LoadedPlugin;

let store: PaneStore;

function mount(
  node: ReactNode,
  at: { ownsTop: boolean; end: boolean } = { ownsTop: true, end: true },
) {
  return render(
    <TestSurface
      store={store}
      plugins={[panePlugin, hostPlugin]}
      basePath={app.basePath}
    >
      <SurfaceChromeContext.Provider
        value={{ contentOwnsTopChrome: at.ownsTop }}
      >
        <PaneLayoutContext.Provider
          value={{ onDoubleClickHeader: () => {}, atSurfaceEnd: at.end }}
        >
          {node}
        </PaneLayoutContext.Provider>
      </SurfaceChromeContext.Provider>
    </TestSurface>,
  );
}

const band = (
  <PaneHeaderBand className="band">
    <PaneLeadControls pane={pane} />
    <span>subject</span>
    <PaneHeaderBandLine className="line">
      <PaneEndControls pane={pane} />
    </PaneHeaderBandLine>
  </PaneHeaderBand>
);

describe("PaneHeaderBand", () => {
  beforeEach(() => {
    store = createTestSurfaceStore({ live: false });
  });
  afterEach(cleanup);

  it("reserves the floating bar's room and anchors it at the surface's top-right corner", () => {
    const { container } = mount(band);
    const el = container.querySelector<HTMLElement>(".band");
    expect(el?.className).toContain("pr-floating-bar-room");
    expect(el?.className).toContain("anchor-floating-bar-band");
    // The line its end controls sit on is the one the bar centres on.
    expect(container.querySelector(".line")?.className).toContain(
      "anchor-floating-bar-line",
    );
  });

  it("reserves nothing away from the corner: neither the end column nor under a toolbar", () => {
    for (const at of [
      { ownsTop: true, end: false },
      { ownsTop: false, end: true },
    ]) {
      const { container } = mount(band, at);
      expect(
        container.querySelector(
          ".pr-floating-bar-room, .anchor-floating-bar-band, .anchor-floating-bar-line",
        ),
      ).toBeNull();
      cleanup();
    }
  });

  it("refuses the end controls outside a pane header", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => mount(<PaneEndControls pane={pane} />)).toThrow(
      /outside a pane header/,
    );
  });

  it("refuses a band drawing the end controls without the lead", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() =>
      mount(
        <PaneHeaderBand>
          <PaneEndControls pane={pane} />
        </PaneHeaderBand>,
      ),
    ).toThrow(/without PaneLeadControls/);
  });
});
