import {
  Children,
  createContext,
  useContext,
  useEffect,
  useRef,
  type ReactNode,
  type Ref,
} from "react";
import {
  CollapsibleChevron,
  FoldMotion,
  useCollapsible,
} from "@plugins/primitives/plugins/collapsible/web";
import { RowActions } from "@plugins/primitives/plugins/row-actions/web";
import { SectionHeaderRow } from "@plugins/primitives/plugins/css/plugins/row/web";
import { selectScopeProps } from "@plugins/primitives/plugins/select-scope/web";
import {
  ControlSizeProvider,
  SidewaysScrollProvider,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import {
  Scroll,
  type ScrollKeep,
} from "@plugins/primitives/plugins/css/plugins/scroll/web";
import { Sticky } from "@plugins/primitives/plugins/css/plugins/sticky/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import "./parts.css";

// Surface parts (research/2026-11-27-global-surface-parts.md).
//
// A closed list of surfaces and content parts, none of which can state an
// inset: no part takes `className`, a padding prop or a `style`. Where a part
// sits (on the region's `edge`, `fill` or `text`) is the part's own, and the
// distances are the surface's skin (`parts.css`).
//
// `data-geo` is the one attribute a part forwards: the measurement hook of
// the layout-geometry harness.

interface Measured {
  "data-geo"?: string;
}

/**
 * The bars of one edge of a surface: one bar, or one per item of an array
 * (0..n of them stack).
 */
export type PartBars = ReactNode | readonly ReactNode[];

function barList(bars: PartBars): readonly ReactNode[] {
  if (bars === undefined || bars === null || bars === false) return [];
  return Array.isArray(bars) ? (bars as readonly ReactNode[]) : [bars];
}

function Bars({
  edge,
  lead,
  bars,
  surface,
}: {
  edge: "top" | "bottom";
  /** A card's bars reserve no scrollbar gutter (its body does not scroll). */
  surface?: "card";
  /** A bar the surface draws itself, before the caller's (a title bar). */
  lead?: ReactNode;
  bars: PartBars;
}) {
  const list = barList(bars);
  if (lead === undefined && list.length === 0) return null;
  return (
    <div className="part-bars" data-edge={edge} data-surface={surface}>
      {lead}
      {list.map((bar, index) => (
        // A surface's bars are a fixed, positional list: a bar has no identity
        // but its place.
        <div key={index} className="part-bar">
          {bar}
        </div>
      ))}
    </div>
  );
}

// ── The head anatomy ────────────────────────────────────────────────
//
// Every head — a page's (`Part.Head`), a card's — is a row with a title: a
// lead glyph, the title, a muted hint and controls at the line's end, then an
// optional `meta` block under the line (a description, a wrapping run of
// chips). One anatomy, so a header with a second line is not a variant.

/** What the first line of a head holds, beside its title. */
interface HeadLine {
  /** A leading glyph, before the title. */
  icon?: ReactNode;
  /** Muted text at the end of the title line (a count, a total, a state). */
  hint?: ReactNode;
  /** Controls at the end of the title line. */
  actions?: ReactNode;
}

function HeadEnd({ hint, actions }: Pick<HeadLine, "hint" | "actions">) {
  return (
    <>
      {hint === undefined ? null : (
        <span className="part-row-trail">
          <Text variant="caption">{hint}</Text>
        </span>
      )}
      {actions === undefined ? null : (
        <div className="part-bar-actions">
          <RowActions pin={null} alwaysVisible>
            {actions}
          </RowActions>
        </div>
      )}
    </>
  );
}

// ── Surfaces ────────────────────────────────────────────────────────

/**
 * How many cards enclose this one, inside the nearest pane or panel: a card
 * inside a card is drawn as a well. A pane and a panel start the count again,
 * so a card in a popover opened from a card is a card.
 */
const CardDepthContext = createContext(0);

/**
 * How a pane's body meets the pane edge.
 *
 * - `flow`: the body pads to `text` and scrolls with the pane (a detail, a
 *   form, a dashboard).
 * - `reading`: a centred text column of at most the reading measure; the
 *   `edge` is still the pane's, so a Rule or a Full still reaches it.
 * - `wide`: the same centred column at the wide measure, for a page that is
 *   not prose but should not run the width of a large window (a dashboard, a
 *   detail of cards, a settings page).
 * - `page`: the pane is a page: one centred column under a max width, on a
 *   wider side inset than `flow`'s. The pane states only that; the column's
 *   max width, its side inset and its block padding are the app's theme's
 *   (`partPage*`, `ui/tokens/surface-parts`), never a prop.
 * - `fill`: the body pays no inset; its one child fills it (a DataView, a
 *   canvas, an editor).
 */
export type PaneLayout = "flow" | "reading" | "wide" | "page" | "fill";

export interface PartPaneProps {
  /** Bars pinned under the pane header: one, or an array of them. */
  toolbar?: PartBars;
  /** Bars pinned at the pane's bottom: one, or an array of them. */
  footer?: PartBars;
  /**
   * Chrome floating over the body, between the bars, that does not scroll
   * with it: a jump button, a progress card, a scrim. Place each piece with
   * `<Pin>`; the layer itself takes no pointer.
   */
  overlay?: ReactNode;
  layout: PaneLayout;
  /**
   * The body scroller's keep across a reload (`Scroll`'s `keep`). Leave it
   * unset: the build writes the pane's call site here, so the body is kept
   * under where the pane is written, not under this file.
   */
  keep?: ScrollKeep;
  children: ReactNode;
}

/**
 * The body of a pane. A real pane does not write it: `<PaneChrome layout>`
 * renders it (and no scroller of its own), so a pane cannot be on the part
 * without its scroller. Written directly only where there is no pane (an
 * exhibit's stage). The pane's header stays `PaneChrome`'s: its title and
 * actions come from `Pane.define`. The body scrolls in this part's scroller
 * between the bars, so a sticky child pins directly under them.
 */
function PartPane({
  toolbar,
  footer,
  overlay,
  layout,
  keep,
  children,
}: PartPaneProps) {
  return (
    <CardDepthContext.Provider value={0}>
      <div className="part-surface part-pane" data-layout={layout}>
        <Bars edge="top" bars={toolbar} />
        <div className="part-body">
          <Scroll axis="y" fill keep={keep} className="part-scroll">
            <div className="part-region">{children}</div>
          </Scroll>
          {overlay === undefined ? null : (
            <div className="part-overlay">{overlay}</div>
          )}
        </div>
        <Bars edge="bottom" bars={footer} />
      </div>
    </CardDepthContext.Provider>
  );
}

/** The body region of a pane, where a `Part.StandIn` must stand. */
const PANE_REGION = ".part-pane > .part-body > .part-scroll > .part-region";

export interface PartStandInProps {
  children: ReactNode;
}

/**
 * What stands in for a pane's WHOLE body while the content cannot be drawn:
 * loading, failed, missing, unavailable. Written as the body's child in place
 * of the content, it gives the pane a `fill` body whatever its `layout` says
 * (`parts.css`), so the pane states the layout of its content once and a state
 * needs no layout of its own. It draws nothing: the state inside (`Loading`, a
 * `Placeholder`, an error block) keeps its own edge, as in any pane body.
 *
 * Only as the one child of a pane's body (through components and fragments,
 * not through an element, and with nothing beside it): a state inside the
 * content (a loading card) is not a stand-in.
 */
function PartStandIn({ children }: PartStandInProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  // Compensates for: a state (`Loading`, `Placeholder`, an error block) pays
  // the pane edge itself, so it needs another body than the content, and the
  // stylesheet tells the two apart by where this marker stands
  // (`.part-region:has(> .part-stand-in)`). Position is therefore part of the
  // contract and no prop type states it: one element down, the stylesheet no
  // longer sees the marker and the state would silently keep the content's
  // inset; beside content, the content would silently lose it. Goes with the
  // marker once states stand on `text` like any part (the frozen `Part.State`;
  // research/2026-11-27-global-surface-parts.md, "What a token could not
  // express", 3).
  useEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const region = el.parentElement;
    if (region?.matches(PANE_REGION) !== true)
      throw new Error(
        "Part.StandIn is not a direct child of a pane's body: write it in place of the " +
          "content of a <PaneChrome layout> (or a Part.Pane), with no element between them. " +
          "A state inside the content is not a stand-in: write the state itself there.",
      );
    if (region.children.length !== 1)
      throw new Error(
        "Part.StandIn stands beside other content in a pane's body: it stands in for the " +
          "WHOLE body (it takes the content's inset away), so render it in place of the " +
          "content, never next to it.",
      );
  }, []);
  return (
    <div ref={ref} className="part-stand-in">
      {children}
    </div>
  );
}

/**
 * What kind of floating surface a panel is: its skin.
 *
 * - `menu` (the default): a menu, a popover, a list panel. The panel pad
 *   around the body, rows on the fill edge.
 * - `card`: a floating detail card (a record's card over a canvas). The card
 *   pad around the body, as in a `Part.Card`, and around its footer, which
 *   holds the card's main action.
 */
export type PanelSkin = "menu" | "card";

/**
 * How a panel's body meets the panel's edge: `flow` (the default) pads to
 * `text`; `fill` pays no inset, on either axis — its one child (a DataView,
 * a tree, a table) runs edge to edge under the header's hairline and keeps
 * its own gutter. The same two words as a card's `layout`.
 */
export type PanelLayout = "flow" | "fill";

export interface PartPanelProps {
  skin?: PanelSkin;
  layout?: PanelLayout;
  /** The title bar. */
  header?: ReactNode;
  /** Bars under the header (a search field, tabs): one, or an array. */
  toolbar?: PartBars;
  /**
   * One block edge to edge at the top of the body, scrolling with it (a
   * hero image, a preview). Not a bar: it has no hairline and does not stay.
   */
  media?: ReactNode;
  /** Bars at the bottom (actions, a status line): one, or an array. */
  footer?: PartBars;
  /**
   * The body scroller's keep across a reload (`Scroll`'s `keep`). Leave it
   * unset: the build writes the panel's call site here, so the body is kept
   * under where the panel is written, not under this file.
   */
  keep?: ScrollKeep;
  children: ReactNode;
}

/**
 * The content of a floating or docked surface: a popover, a menu, a dialog,
 * a sheet, a sidebar. One anatomy; the host (what floats it, how wide, how
 * tall) is not its business, and neither is any inset.
 */
function PartPanel({
  skin = "menu",
  layout = "flow",
  header,
  toolbar,
  media,
  footer,
  keep,
  children,
}: PartPanelProps) {
  return (
    <CardDepthContext.Provider value={0}>
      <div
        className="part-surface part-panel"
        data-skin={skin}
        data-layout={layout}
      >
        <Bars
          edge="top"
          lead={
            header === undefined ? undefined : (
              <div className="part-bar">{header}</div>
            )
          }
          bars={toolbar}
        />
        {/* Both axes on purpose (a base-ui ScrollArea viewport does): a part on
          `edge` ends exactly on the padding edge, so it cannot create sideways
          scroll. */}
        <Scroll axis="both" fill keep={keep} className="part-scroll">
          {media === undefined ? null : (
            <div className="part-media">{media}</div>
          )}
          <div className="part-region">{children}</div>
        </Scroll>
        <Bars edge="bottom" bars={footer} />
      </div>
    </CardDepthContext.Provider>
  );
}

/** A fold whose state the caller holds. */
export interface PartFoldState {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * A card's head: a title, which may fold the card — or no title, and then no
 * fold (the header is the trigger).
 */
type PartCardHead =
  | {
      /** The card's title, in its header bar. */
      title: ReactNode;
      /**
       * Make the header fold the card: starting `open` or `closed`, or held
       * by the caller (a host that remembers which of its cards are open).
       */
      collapsible?: "open" | "closed" | PartFoldState;
      /** Lines under the title line: a description, a run of chips. */
      meta?: ReactNode;
    }
  | { title?: undefined; collapsible?: never; meta?: never; icon?: never };

/**
 * How a card's body meets the card's edge: `flow` (the default) pads to
 * `text`; `fill` pays no inset — its one child (a table, a DataView, a code
 * block, a tree) runs edge to edge and keeps its own gutter. The same two
 * words as a pane's `layout`.
 */
export type CardLayout = "flow" | "fill";

/** The tallest a card's body grows before it scrolls inside the card. */
export type CardMaxHeight = "sm" | "md" | "lg";

interface PartCardBase extends Measured, HeadLine {
  /** One block edge to edge, above the body (an image, a preview). */
  media?: ReactNode;
  /** Bars under the header: one, or an array. */
  toolbar?: PartBars;
  /** Bars at the bottom: one, or an array. */
  footer?: PartBars;
  layout?: CardLayout;
  /**
   * Bound the body: past this height it scrolls inside the card, between the
   * card's bars. Without it a card is as tall as its content.
   */
  maxHeight?: CardMaxHeight;
  /** The body. Without one the card is its header alone (a one-line card). */
  children?: ReactNode;
  /**
   * The card's outer element, for a host that scrolls a card into view
   * (`detail-sections`' reveal). Never needed to style or size it.
   */
  ref?: Ref<HTMLElement>;
}

export type PartCardProps = PartCardBase & PartCardHead;

/**
 * A boxed surface inside another surface's body.
 *
 * Its head is the row every collapsible section header in the app is
 * (`SectionHeaderRow`, in the `title` treatment): a leading chevron when the
 * card folds, the icon, the title, and `hint` and `actions` at the line's
 * end, drawn at `sm` control density. A one-line card (no body) keeps the
 * chevron's box without its ink, so its title stands on the same column as
 * the folding cards it is stacked with.
 *
 * A folded body is unmounted (`FoldMotion`), and mounted again, hidden, while
 * the pointer rests on the head: anything that must keep running while the
 * card is shut does not belong in the body.
 *
 * The card is a select scope, as every raised surface is: a click into it and
 * Ctrl+A selects the card's content only.
 */
function PartCard({
  title,
  icon,
  hint,
  actions,
  meta,
  collapsible,
  media,
  toolbar,
  footer,
  layout = "flow",
  maxHeight,
  children,
  ref,
  "data-geo": geo,
}: PartCardProps) {
  const depth = useContext(CardDepthContext);
  const { open, toggle, triggerControlProps, contentProps } = useCollapsible(
    typeof collapsible === "object"
      ? collapsible
      : { defaultOpen: collapsible !== "closed" },
  );
  // The header is the trigger: with no title there is nothing to fold with.
  const folds = collapsible !== undefined && title !== undefined;
  const region =
    // Nothing to show (no children, or a condition that rendered none): the
    // card is its header alone.
    Children.toArray(children).length === 0 ? null : (
      <div className="part-region" data-surface="card" data-layout={layout}>
        {children}
      </div>
    );
  const hasHead =
    title !== undefined || actions !== undefined || hint !== undefined;
  const header = !hasHead ? undefined : (
    <div className="part-bar part-card-head">
      {folds ? (
        <SectionHeaderRow
          variant="title"
          className="part-card-head-row"
          open={open}
          onClick={toggle}
          // Written at both rows, not hoisted: the row-actions lint follows
          // `actions` only into an `actions` attribute.
          actions={
            hint === undefined && actions === undefined ? undefined : (
              <ControlSizeProvider size="sm">
                {hint === undefined ? null : (
                  <Text variant="caption">{hint}</Text>
                )}
                {actions}
              </ControlSizeProvider>
            )
          }
          // What makes the row this card's trigger, beside its click: the
          // region it controls, and the warm-up of that region while the
          // pointer rests on the head.
          aria-controls={triggerControlProps["aria-controls"]}
          onPointerEnter={triggerControlProps.onPointerEnter}
          onPointerLeave={triggerControlProps.onPointerLeave}
          onFocus={triggerControlProps.onFocus}
          onBlur={triggerControlProps.onBlur}
        >
          {icon}
          {title}
        </SectionHeaderRow>
      ) : (
        <SectionHeaderRow
          variant="title"
          className="part-card-head-row"
          collapsible={false}
          // A one-line card keeps the chevron's box (not its ink), so its
          // title is on the column of the folding cards beside it; a card
          // with a body that does not fold reserves nothing.
          disclosure={region === null ? "lead" : "none"}
          // Written at both rows, not hoisted: the row-actions lint follows
          // `actions` only into an `actions` attribute.
          actions={
            hint === undefined && actions === undefined ? undefined : (
              <ControlSizeProvider size="sm">
                {hint === undefined ? null : (
                  <Text variant="caption">{hint}</Text>
                )}
                {actions}
              </ControlSizeProvider>
            )
          }
        >
          {icon}
          {title}
        </SectionHeaderRow>
      )}
      {meta === undefined ? null : <div className="part-head-meta">{meta}</div>}
    </div>
  );
  // A bounded card scrolls its body like a pane does: the bars stay, and they
  // reserve the body's scrollbar gutter.
  const bounded = maxHeight !== undefined && region !== null;
  const barSurface = bounded ? undefined : "card";
  const bare =
    region === null &&
    media === undefined &&
    barList(toolbar).length === 0 &&
    barList(footer).length === 0;
  const body = (
    <>
      {media === undefined ? null : <div className="part-media">{media}</div>}
      {bounded ? (
        <Scroll axis="y" className="part-scroll" data-max={maxHeight}>
          {region}
        </Scroll>
      ) : (
        region
      )}
      <Bars edge="bottom" surface={barSurface} bars={footer} />
    </>
  );
  return (
    <CardDepthContext.Provider value={depth + 1}>
      <div
        ref={(el) => {
          if (typeof ref === "function") ref(el);
          else if (ref) ref.current = el;
        }}
        {...selectScopeProps}
        className="part-surface part-card part-block"
        data-well={depth % 2 === 1 ? "" : undefined}
        data-clip={bounded || layout === "fill" ? "" : undefined}
        data-bare={bare ? "" : undefined}
        data-folded={folds && !open ? "" : undefined}
        data-headless={
          !hasHead && media === undefined && barList(toolbar).length === 0
            ? ""
            : undefined
        }
        data-geo={geo}
      >
        {/* A drawn box ends the sideways-scroll region, as every raised
            surface does: a wide table inside squeezes into the card. */}
        <SidewaysScrollProvider value={false}>
          <Bars
            edge="top"
            surface={barSurface}
            lead={header}
            bars={folds && !open ? [] : toolbar}
          />
          {folds ? (
            <FoldMotion {...contentProps}>
              <div className="part-fold">{body}</div>
            </FoldMotion>
          ) : (
            body
          )}
        </SidewaysScrollProvider>
      </div>
    </CardDepthContext.Provider>
  );
}

// ── Content parts ───────────────────────────────────────────────────

export interface PartSectionProps extends Measured {
  /** The section's label, on `text`. */
  label: ReactNode;
  /** A count shown after the label. */
  count?: number;
  /** Muted text at the end of the head (a total, a state). */
  hint?: ReactNode;
  /** Controls at the end of the head. */
  actions?: ReactNode;
  /** Make the head fold the section, starting `open` or `closed`. */
  collapsible?: "open" | "closed";
  children: ReactNode;
}

/** A labelled group. It adds no inset: sections nest for free. */
function PartSection({
  label,
  count,
  hint,
  actions,
  collapsible,
  children,
  "data-geo": geo,
}: PartSectionProps) {
  const { open, triggerProps, contentProps } = useCollapsible({
    defaultOpen: collapsible !== "closed",
  });
  const folds = collapsible !== undefined;
  const title = (
    <>
      <Text variant="caption">{label}</Text>
      {count === undefined ? null : (
        <Text variant="caption" tone="faint">
          {count}
        </Text>
      )}
    </>
  );
  return (
    <section className="part-section part-block" data-geo={geo}>
      <div className="part-section-head">
        {folds ? (
          <button
            className="part-section-label part-section-trigger"
            {...triggerProps}
          >
            <CollapsibleChevron open={open} />
            {title}
          </button>
        ) : (
          <div className="part-section-label">{title}</div>
        )}
        <HeadEnd hint={hint} actions={actions} />
      </div>
      {folds ? (
        <FoldMotion {...contentProps} className="part-section-fold">
          <div className="part-section-body">{children}</div>
        </FoldMotion>
      ) : (
        <div className="part-section-body">{children}</div>
      )}
    </section>
  );
}

export interface PartHeadProps extends Measured, HeadLine {
  /** The heading, on `text`. */
  title: ReactNode;
  /**
   * Lines under the title line, each child one line: a subtitle, a
   * description, a `<Cluster>` of chips.
   */
  meta?: ReactNode;
}

/**
 * A page's or a block's heading: a lead (a glyph, an avatar, a tile of any
 * size), and beside it a title line (title, a muted hint and controls at its
 * end) over optional `meta` lines, which start where the title does. In a
 * body it scrolls with the content; as a pane's or a panel's `toolbar` bar it
 * stays.
 */
function PartHead({
  title,
  icon,
  hint,
  actions,
  meta,
  "data-geo": geo,
}: PartHeadProps) {
  return (
    <header className="part-head part-block" data-geo={geo}>
      {icon === undefined ? null : (
        <span className="part-head-icon">{icon}</span>
      )}
      <div className="part-head-text">
        <div className="part-head-line">
          <div className="part-bar-title">
            <Text variant="title" as="h2">
              {title}
            </Text>
          </div>
          <HeadEnd hint={hint} actions={actions} />
        </div>
        {meta === undefined ? null : (
          <div className="part-head-meta">{meta}</div>
        )}
      </div>
    </header>
  );
}

export interface PartGroupProps extends Measured {
  children: ReactNode;
}

/**
 * Blocks that belong together, with no label: a paragraph and its button, a
 * field and its help text. They keep the surface's tight step between them,
 * where the blocks of a body keep its wide one.
 */
function PartGroup({ children, "data-geo": geo }: PartGroupProps) {
  return (
    <div className="part-group part-block" data-geo={geo}>
      {children}
    </div>
  );
}

export interface PartPinnedProps extends Measured {
  children: ReactNode;
}

/**
 * A band that pins to the top of the body it scrolls in: its box on `edge`,
 * masking what scrolls under it edge to edge, its content on `text`. The one
 * part that pins; a surface's bars do not scroll at all.
 */
function PartPinned({ children, "data-geo": geo }: PartPinnedProps) {
  return (
    <Sticky mask className="part-pinned" data-geo={geo}>
      {children}
    </Sticky>
  );
}

/** Whether the rows of the enclosing `Rows` keep a lead cell. */
const RowsLeadContext = createContext(false);

export interface PartRowsProps extends Measured {
  /**
   * Every row keeps a lead cell (its `icon`, or the room for one), and the
   * group publishes the `label` edge: where a row's label starts. A
   * `Disclosure` body and anything else placed on `label` aligns there.
   */
  lead?: boolean;
  children: ReactNode;
}

/** A group of rows, with no gap between them. */
function PartRows({ lead = false, children, "data-geo": geo }: PartRowsProps) {
  return (
    <RowsLeadContext.Provider value={lead}>
      <div
        className="part-rows part-block"
        data-lead={lead ? "" : undefined}
        data-geo={geo}
      >
        {children}
      </div>
    </RowsLeadContext.Provider>
  );
}

export interface PartRowProps extends Measured {
  /** A leading glyph, in the row's lead cell. */
  icon?: ReactNode;
  /** Muted text after the label. */
  hint?: ReactNode;
  /** Controls or a value at the row's end. */
  trailing?: ReactNode;
  /** Draw the row as the current one. */
  selected?: boolean;
  /** Makes the row a button. Without it the row is static. */
  onSelect?: () => void;
  children: ReactNode;
}

/**
 * A single-line row: its box on `fill`, its content on `text`. The row pad is
 * the distance between the two edges, so a row's text and a label's text
 * cannot disagree.
 */
function PartRow({
  icon,
  hint,
  trailing,
  selected = false,
  onSelect,
  children,
  "data-geo": geo,
}: PartRowProps) {
  const lead = useContext(RowsLeadContext);
  const content = (
    <>
      {lead || icon !== undefined ? (
        <span className="part-row-lead">{icon}</span>
      ) : null}
      <span className="part-row-label">
        <Text variant="body">{children}</Text>
      </span>
      {hint === undefined ? null : (
        <span className="part-row-trail">
          <Text variant="caption">{hint}</Text>
        </span>
      )}
      {trailing === undefined ? null : (
        <span className="part-row-trail">{trailing}</span>
      )}
    </>
  );
  if (onSelect === undefined) {
    return (
      <div
        className="part-row part-at-fill"
        aria-current={selected ? "true" : undefined}
        data-geo={geo}
      >
        {content}
      </div>
    );
  }
  return (
    <button
      type="button"
      className="part-row part-at-fill"
      aria-current={selected ? "true" : undefined}
      data-geo={geo}
      onClick={onSelect}
    >
      {content}
    </button>
  );
}

export interface PartDisclosureProps extends Measured {
  /** The row's label. */
  label: ReactNode;
  /** Muted text after the label. */
  hint?: ReactNode;
  /** Start `open` or `closed` (the default). */
  initial?: "open" | "closed";
  /** The body, aligned on the row's `label` edge. */
  children: ReactNode;
}

/**
 * A row that opens a body aligned on the row's label: the chevron is the
 * row's lead cell, and the body starts where the label does.
 */
function PartDisclosure({
  label,
  hint,
  initial = "closed",
  children,
  "data-geo": geo,
}: PartDisclosureProps) {
  const { open, triggerProps, contentProps } = useCollapsible({
    defaultOpen: initial === "open",
  });
  return (
    <div className="part-disclosure part-block" data-geo={geo}>
      <button className="part-row part-at-fill" {...triggerProps}>
        <span className="part-row-lead">
          <CollapsibleChevron open={open} />
        </span>
        <span className="part-row-label">
          <Text variant="body">{label}</Text>
        </span>
        {hint === undefined ? null : (
          <span className="part-row-trail">
            <Text variant="caption">{hint}</Text>
          </span>
        )}
      </button>
      <FoldMotion {...contentProps}>
        <div className="part-on-label part-disclosure-body">{children}</div>
      </FoldMotion>
    </div>
  );
}

export interface PartFact {
  /** The item's label; also its identity in the list. */
  label: string;
  value: ReactNode;
}

export interface PartFactsProps extends Measured {
  items: readonly PartFact[];
  /** A hairline on `edge` between items. */
  ruled?: boolean;
}

/** A key/value list: label and value on `text`. */
function PartFacts({ items, ruled = false, "data-geo": geo }: PartFactsProps) {
  return (
    <dl
      className="part-facts part-block"
      data-ruled={ruled ? "" : undefined}
      data-geo={geo}
    >
      {items.map((item) => (
        <div key={item.label} className="part-fact">
          <dt>
            <Text variant="body">{item.label}</Text>
          </dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A hairline on `edge`. */
function PartRule({ "data-geo": geo }: Measured) {
  return (
    <div role="separator" className="part-rule part-at-edge" data-geo={geo} />
  );
}

export interface PartFullProps extends Measured {
  children: ReactNode;
}

/**
 * The placement of a block that spans the region edge to edge: media, a
 * table, a DataView. Its content keeps its own gutter (a DataView's rows pay
 * the surface's inset themselves).
 */
function PartFull({ children, "data-geo": geo }: PartFullProps) {
  return (
    <div className="part-full part-at-edge" data-geo={geo}>
      {children}
    </div>
  );
}

export interface PartStripProps extends Measured {
  children: ReactNode;
}

/** One line that scrolls sideways edge to edge, its content starting on `text`. */
function PartStrip({ children, "data-geo": geo }: PartStripProps) {
  return (
    <div className="part-strip part-at-edge" data-geo={geo}>
      {children}
    </div>
  );
}

export interface PartStateProps extends Measured {
  /** `error` for a failure; `muted` (the default) for empty and loading. */
  tone?: "muted" | "error";
  /** Centre the state in the room it is given (an empty pane). */
  centred?: boolean;
  children: ReactNode;
}

/** Text standing in for content (empty, loading, failed), on `text`. */
function PartState({
  tone = "muted",
  centred = false,
  children,
  "data-geo": geo,
}: PartStateProps) {
  return (
    <div
      className="part-state part-block"
      data-tone={tone}
      data-centred={centred ? "" : undefined}
      data-geo={geo}
    >
      {children}
    </div>
  );
}

export interface PartCalloutProps extends Measured {
  tone?: "neutral" | "info" | "success" | "warning" | "error";
  /** A leading glyph; the body starts past it, on one edge at every line. */
  icon?: ReactNode;
  /** Controls at the callout's end. */
  actions?: ReactNode;
  children: ReactNode;
}

/** A toned box on `text`: a notice, a warning, a hint. */
function PartCallout({
  tone = "neutral",
  icon,
  actions,
  children,
  "data-geo": geo,
}: PartCalloutProps) {
  return (
    <div className="part-callout part-block" data-tone={tone} data-geo={geo}>
      <div className="part-callout-main">
        {icon === undefined ? null : (
          <span className="part-callout-icon">{icon}</span>
        )}
        <div className="part-callout-body">{children}</div>
      </div>
      {actions === undefined ? null : (
        <div className="part-callout-actions">
          <RowActions pin={null} alwaysVisible>
            {actions}
          </RowActions>
        </div>
      )}
    </div>
  );
}

export interface PartOptionProps extends Measured {
  title: ReactNode;
  /** Supporting text under the title; it may wrap. */
  description?: ReactNode;
  /** A value or control at the option's end. */
  trailing?: ReactNode;
  selected?: boolean;
  onSelect: () => void;
}

/** A bordered, multi-line choice row, its box on `text`. */
function PartOption({
  title,
  description,
  trailing,
  selected = false,
  onSelect,
  "data-geo": geo,
}: PartOptionProps) {
  return (
    <button
      type="button"
      role="radio"
      className="part-option part-block"
      aria-checked={selected}
      data-geo={geo}
      onClick={onSelect}
    >
      <span className="part-option-body">
        <Text variant="label">{title}</Text>
        {description === undefined ? null : (
          <Text variant="caption" tone="muted" as="span">
            {description}
          </Text>
        )}
      </span>
      {trailing === undefined ? null : (
        <span className="part-option-trail">{trailing}</span>
      )}
    </button>
  );
}

export interface PartTimelineItem {
  /** The item's identity in the list. */
  id: string;
  title: ReactNode;
  /** Muted text at the end of the title line (a time, a duration). */
  meta?: ReactNode;
  /** `upcoming` (the default) draws a hollow node. */
  state?: "done" | "active" | "upcoming";
  /** The item's content, under its title on the `label` edge. */
  body?: ReactNode;
}

export interface PartTimelineProps extends Measured {
  items: readonly PartTimelineItem[];
}

/**
 * Steps or events on a node rail. The rail is the lead cell, so every item's
 * title and body start on the `label` edge.
 */
function PartTimeline({ items, "data-geo": geo }: PartTimelineProps) {
  return (
    <ol className="part-timeline part-block" data-geo={geo}>
      {items.map((item) => (
        <li
          key={item.id}
          className="part-timeline-item"
          data-state={item.state ?? "upcoming"}
        >
          <span className="part-timeline-rail" aria-hidden="true">
            <span className="part-timeline-node" />
            <span className="part-timeline-line" />
          </span>
          <div className="part-timeline-body">
            <div className="part-timeline-head">
              <span className="part-timeline-title">
                <Text variant="label">{item.title}</Text>
              </span>
              {item.meta === undefined ? null : (
                <Text variant="caption" tone="muted">
                  {item.meta}
                </Text>
              )}
            </div>
            {item.body}
          </div>
        </li>
      ))}
    </ol>
  );
}

/**
 * The closed list of surfaces and content parts. Surfaces: `Pane` (the body
 * of a pane), `Panel`, `Card`. Content parts go in any surface's body, at any
 * depth.
 */
export const Part = {
  Pane: PartPane,
  Panel: PartPanel,
  Card: PartCard,
  Head: PartHead,
  Section: PartSection,
  Group: PartGroup,
  Pinned: PartPinned,
  Rows: PartRows,
  Row: PartRow,
  Disclosure: PartDisclosure,
  Facts: PartFacts,
  Rule: PartRule,
  Full: PartFull,
  Strip: PartStrip,
  State: PartState,
  StandIn: PartStandIn,
  Callout: PartCallout,
  Option: PartOption,
  Timeline: PartTimeline,
};
