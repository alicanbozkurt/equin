import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { PHONE_QUERY } from "@plugins/primitives/plugins/dom/plugins/input-mode/core";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogTitle } from "../components/ui/dialog";
import { BottomSheet } from "../components/ui/bottom-sheet";

/**
 * On a phone (the window under 768px) every floating surface draws as a
 * bottom sheet by itself — the caller passes nothing — and stays the floating
 * panel on a desktop. `phone="anchored"` keeps one beside its anchor.
 */

const realMatchMedia = window.matchMedia;

function asPhone(phone: boolean) {
  vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({
    ...realMatchMedia(query),
    matches: phone && query === PHONE_QUERY,
  }));
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const panelOf = (text: string) =>
  document
    .evaluate(
      `//*[text()="${text}"]`,
      document.body,
      null,
      XPathResult.FIRST_ORDERED_NODE_TYPE,
    )
    .singleNodeValue?.parentElement?.closest<HTMLElement>(
      "[data-overlay-panel]",
    ) ?? null;

const grabberIn = (el: Element | null) =>
  el?.querySelector('[data-slot="sheet-top"]') ?? null;

function OpenPopover({ phone }: { phone?: "sheet" | "anchored" }) {
  return (
    <Popover open onOpenChange={() => {}}>
      <PopoverTrigger>open</PopoverTrigger>
      <PopoverContent {...(phone ? { phone } : {})}>
        <span>body</span>
      </PopoverContent>
    </Popover>
  );
}

describe("sheet form", () => {
  it("a popover is a sheet on a phone", () => {
    asPhone(true);
    render(<OpenPopover />);
    const panel = panelOf("body");
    expect(panel?.hasAttribute("data-sheet-mover")).toBe(true);
    expect(grabberIn(panel)).not.toBeNull();
  });

  it("a popover is the floating panel on a desktop", () => {
    asPhone(false);
    render(<OpenPopover />);
    const panel = panelOf("body");
    expect(panel).not.toBeNull();
    expect(panel?.hasAttribute("data-sheet-mover")).toBe(false);
    expect(grabberIn(panel)).toBeNull();
  });

  it("an anchored popover stays beside its anchor on a phone", () => {
    asPhone(true);
    render(<OpenPopover phone="anchored" />);
    const panel = panelOf("body");
    expect(panel?.hasAttribute("data-sheet-mover")).toBe(false);
  });

  it("a menu is a sheet on a phone", () => {
    asPhone(true);
    render(
      <DropdownMenu open onOpenChange={() => {}}>
        <DropdownMenuTrigger>menu</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Rename</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    expect(panelOf("Rename")?.hasAttribute("data-sheet-mover")).toBe(true);
  });

  it("a dialog is a sheet on a phone: its popup moves, its panel is the body", () => {
    asPhone(true);
    render(
      <Dialog open onOpenChange={() => {}}>
        <DialogContent>
          <DialogTitle>Title</DialogTitle>
          <span>body</span>
        </DialogContent>
      </Dialog>,
    );
    const panel = panelOf("body");
    expect(panel?.hasAttribute("data-sheet-mover")).toBe(false);
    expect(panel?.closest("[data-sheet-mover]")).not.toBeNull();
    expect(grabberIn(panel)).not.toBeNull();
  });

  it("a dialog keeps its centred form on a desktop", () => {
    asPhone(false);
    render(
      <Dialog open onOpenChange={() => {}}>
        <DialogContent>
          <DialogTitle>Title</DialogTitle>
          <span>body</span>
        </DialogContent>
      </Dialog>,
    );
    expect(panelOf("body")?.closest("[data-sheet-mover]")).toBeNull();
  });

  it("a BottomSheet is a sheet everywhere, with no scrim when not modal", () => {
    asPhone(false);
    render(
      <BottomSheet title="Panel" open onOpenChange={() => {}} modal={false}>
        <span>body</span>
      </BottomSheet>,
    );
    const panel = panelOf("body");
    expect(panel?.hasAttribute("data-sheet-mover")).toBe(true);
    expect(grabberIn(panel)).not.toBeNull();
    expect(document.querySelector(".bg-scrim")).toBeNull();
  });
});
