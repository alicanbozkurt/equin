import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { useReservesFloatingBar } from "../reserves-floating-bar";

/**
 * The ways out drawn in a band: `PaneLeadControls` and `PaneEndControls` each
 * mark themselves while mounted ({@link useMarkBandControl}), and the band
 * asks whether its end has no lead ({@link PaneHeaderBand}).
 */
interface BandControls {
  /** Marks one drawn; the returned function unmarks it. */
  mark(kind: "lead" | "end"): () => void;
  endWithoutLead(): boolean;
}

function createBandControls(): BandControls {
  const count = { lead: 0, end: 0 };
  return {
    mark(kind) {
      count[kind] += 1;
      return () => {
        count[kind] -= 1;
      };
    },
    endWithoutLead: () => count.end > 0 && count.lead === 0,
  };
}

/**
 * The {@link PaneHeaderBand} the caller is in (`null`: none), whether it
 * reserves the floating bar's room, and the ways out drawn in it. Read by
 * `PaneEndControls` / `PaneLeadControls`, which mark themselves in it, and by
 * {@link PaneHeaderBandLine}.
 */
export const InPaneHeaderContext = createContext<{
  reserves: boolean;
  controls: BandControls;
} | null>(null);

/**
 * Marks one of the band's ways out as drawn while the caller is mounted —
 * `PaneLeadControls` and `PaneEndControls` each call it — so the band can
 * check it holds both ({@link PaneHeaderBand}). Outside a band: nothing.
 */
export function useMarkBandControl(kind: "lead" | "end"): void {
  const controls = useContext(InPaneHeaderContext)?.controls;
  useLayoutEffect(() => controls?.mark(kind), [controls, kind]);
}

/**
 * The header band a pane draws itself in place of `PaneChrome`'s row — a
 * subject wrapping over several lines (Mail's reader), a band floating over
 * the pane's content (Sonata's player and song peek). It takes over the row's
 * surface-edge duty: when the pane is the surface's top-right corner
 * (`useReservesFloatingBar`), the band reserves the global floating bar's room
 * on its right (`pr-floating-bar-room`: nothing outside solo, so the band's
 * content keeps its own end inset and adds the room only when the bar floats)
 * and names itself the bar's anchor, so the bar sits on the band's line and
 * never over the band's end — where a pane's × close is.
 *
 * A band drawn on several lines names the line its end controls sit on with
 * {@link PaneHeaderBandLine}, so the bar centres on that line.
 *
 * The band is the element: the caller lays it out through `className` (a
 * height, a pointer policy) and its content inside. Its end controls are
 * `PaneEndControls`, which throws outside a pane header; a band drawing them
 * draws `PaneLeadControls` too (the band throws otherwise), whose Back is the
 * way out when the pane is drawn alone.
 */
export function PaneHeaderBand({
  className,
  style,
  children,
}: {
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}): ReactNode {
  const reserves = useReservesFloatingBar();
  const [controls] = useState(createBandControls);
  const value = useMemo(() => ({ reserves, controls }), [reserves, controls]);
  // Runs after its children's layout effects, on every commit: by then each
  // drawn way out has marked itself.
  useLayoutEffect(() => {
    // No flaw: a band lays out its own lines (Mail's lead beside a wrapping
    // subject, a peek's title on glass), so the primitive cannot place the
    // lead for it — only require that it draws one. Drawn alone (a phone's
    // stack, a narrow row), the end's × is not drawn and the lead's Back is
    // the way out: a band with only the end left Sonata's song peek with none.
    if (controls.endWithoutLead())
      throw new Error(
        "A PaneHeaderBand draws PaneEndControls without PaneLeadControls: drawn alone " +
          "(a phone, a narrow row) the pane's × is replaced by the lead's Back, so this " +
          "band would have no way out. Draw <PaneLeadControls pane={…} /> at the band's start.",
      );
  });
  return (
    <div
      className={cn(
        className,
        reserves && "pr-floating-bar-room anchor-floating-bar-band",
      )}
      style={style}
    >
      <InPaneHeaderContext.Provider value={value}>
        {children}
      </InPaneHeaderContext.Provider>
    </div>
  );
}

/**
 * One line of a {@link PaneHeaderBand} drawn on several (its tools beside a
 * wrapping subject): while the band reserves, this line is the one the
 * floating bar centres on (`anchor-floating-bar-line`, the innermost anchor),
 * while the band stays the box that reserves the room. Elsewhere it is a plain
 * box, so a band away from the corner never pulls the bar to itself.
 */
export function PaneHeaderBandLine({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}): ReactNode {
  const band = useContext(InPaneHeaderContext);
  if (band === null)
    throw new Error("PaneHeaderBandLine is drawn outside a PaneHeaderBand.");
  return (
    <div className={cn(className, band.reserves && "anchor-floating-bar-line")}>
      {children}
    </div>
  );
}
