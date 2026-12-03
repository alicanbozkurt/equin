import {
  createContext,
  useContext,
  type CSSProperties,
  type ReactNode,
} from "react";
import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { useReservesFloatingBar } from "../reserves-floating-bar";

/**
 * The {@link PaneHeaderBand} the caller is in (`null`: none), and whether it
 * reserves the floating bar's room. Read by `PaneEndControls`, which a pane
 * may only draw inside one, and by {@link PaneHeaderBandLine}.
 */
export const InPaneHeaderContext = createContext<{ reserves: boolean } | null>(
  null,
);

const RESERVING = { reserves: true };
const PLAIN = { reserves: false };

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
 * `PaneEndControls`, which throws outside a pane header.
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
  return (
    <div
      className={cn(
        className,
        reserves && "pr-floating-bar-room anchor-floating-bar-band",
      )}
      style={style}
    >
      <InPaneHeaderContext.Provider value={reserves ? RESERVING : PLAIN}>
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
