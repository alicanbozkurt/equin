import { createContext, useContext, type ReactNode } from "react";
import {
  CollapsibleChevron,
  FoldMotion,
  useCollapsible,
} from "@plugins/primitives/plugins/collapsible/web";
import { RowActions } from "@plugins/primitives/plugins/row-actions/web";
import { Scroll } from "@plugins/primitives/plugins/css/plugins/scroll/web";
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

// ── Surfaces ────────────────────────────────────────────────────────

/**
 * How a pane's body meets the pane edge.
 *
 * - `flow`: the body pads to `text` and scrolls with the pane (a detail, a
 *   form, a dashboard).
 * - `reading`: a centred text column of at most the reading measure; the
 *   `edge` is still the pane's, so a Rule or a Full still reaches it.
 * - `fill`: the body pays no inset; its one child fills it (a DataView, a
 *   canvas, an editor).
 */
export type PaneLayout = "flow" | "reading" | "fill";

export interface PartPaneProps {
  /** Bars pinned under the pane header: one, or an array of them. */
  toolbar?: PartBars;
  /** Bars pinned at the pane's bottom: one, or an array of them. */
  footer?: PartBars;
  layout: PaneLayout;
  children: ReactNode;
}

/**
 * The body of a pane, as the child of its `PaneChrome` (left at its default
 * inset, which declares nothing). The pane's header stays `PaneChrome`'s: its
 * title and actions come from `Pane.define`. The body scrolls in a scroller
 * of its own between the bars, so a sticky child pins directly under them.
 */
function PartPane({ toolbar, footer, layout, children }: PartPaneProps) {
  return (
    <div className="part-surface part-pane" data-layout={layout}>
      <Bars edge="top" bars={toolbar} />
      <Scroll axis="y" fill className="part-scroll">
        <div className="part-region">{children}</div>
      </Scroll>
      <Bars edge="bottom" bars={footer} />
    </div>
  );
}

export interface PartPanelProps {
  /** The title bar. */
  header?: ReactNode;
  /** Bars under the header (a search field, tabs): one, or an array. */
  toolbar?: PartBars;
  /** Bars at the bottom (actions, a status line): one, or an array. */
  footer?: PartBars;
  children: ReactNode;
}

/**
 * The content of a floating or docked surface: a popover, a menu, a dialog,
 * a sheet, a sidebar. One anatomy; the host (what floats it, how wide, how
 * tall) is not its business, and neither is any inset.
 */
function PartPanel({ header, toolbar, footer, children }: PartPanelProps) {
  return (
    <div className="part-surface part-panel">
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
      <Scroll axis="both" fill className="part-scroll">
        <div className="part-region">{children}</div>
      </Scroll>
      <Bars edge="bottom" bars={footer} />
    </div>
  );
}

/**
 * A card's head: a title, which may fold the card — or no title, and then no
 * fold (the header is the trigger).
 */
type PartCardHead =
  | {
      /** The card's title, in its header bar. */
      title: ReactNode;
      /** Make the header fold the card, starting `open` or `closed`. */
      collapsible?: "open" | "closed";
    }
  | { title?: undefined; collapsible?: never };

interface PartCardBase extends Measured {
  /** Controls at the end of the header bar. */
  actions?: ReactNode;
  /** One block edge to edge, above the body (an image, a preview). */
  media?: ReactNode;
  /** Bars under the header: one, or an array. */
  toolbar?: PartBars;
  /** Bars at the bottom: one, or an array. */
  footer?: PartBars;
  children: ReactNode;
}

export type PartCardProps = PartCardBase & PartCardHead;

/** A boxed surface inside another surface's body. */
function PartCard({
  title,
  actions,
  collapsible,
  media,
  toolbar,
  footer,
  children,
  "data-geo": geo,
}: PartCardProps) {
  const { open, triggerProps, contentProps } = useCollapsible({
    defaultOpen: collapsible !== "closed",
  });
  const folds = collapsible !== undefined;
  const header =
    title === undefined && actions === undefined ? undefined : (
      <div className="part-bar">
        {folds ? (
          <button className="part-bar-trigger" {...triggerProps}>
            <CollapsibleChevron open={open} />
            <Text variant="label">{title}</Text>
          </button>
        ) : (
          <div className="part-bar-title">
            <Text variant="label">{title}</Text>
          </div>
        )}
        {actions === undefined ? null : (
          <div className="part-bar-actions">
            <RowActions pin={null} alwaysVisible>
              {actions}
            </RowActions>
          </div>
        )}
      </div>
    );
  const body = (
    <>
      {media === undefined ? null : <div className="part-media">{media}</div>}
      <div className="part-region" data-surface="card">
        {children}
      </div>
      <Bars edge="bottom" surface="card" bars={footer} />
    </>
  );
  return (
    <div className="part-surface part-card" data-geo={geo}>
      <Bars
        edge="top"
        surface="card"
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
    </div>
  );
}

// ── Content parts ───────────────────────────────────────────────────

export interface PartSectionProps extends Measured {
  /** The section's label, on `text`. */
  label: ReactNode;
  /** A count shown after the label. */
  count?: number;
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
    <section className="part-section" data-geo={geo}>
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
        {actions === undefined ? null : (
          <div className="part-bar-actions">
            <RowActions pin={null} alwaysVisible>
              {actions}
            </RowActions>
          </div>
        )}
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
        className="part-rows"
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
    <div className="part-disclosure" data-geo={geo}>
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
      className="part-facts"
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
      className="part-state"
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
  /** Controls at the callout's end. */
  actions?: ReactNode;
  children: ReactNode;
}

/** A toned box on `text`: a notice, a warning, a hint. */
function PartCallout({
  tone = "neutral",
  actions,
  children,
  "data-geo": geo,
}: PartCalloutProps) {
  return (
    <div className="part-callout" data-tone={tone} data-geo={geo}>
      <div className="part-callout-body">{children}</div>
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
      className="part-option"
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
    <ol className="part-timeline" data-geo={geo}>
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
  Section: PartSection,
  Rows: PartRows,
  Row: PartRow,
  Disclosure: PartDisclosure,
  Facts: PartFacts,
  Rule: PartRule,
  Full: PartFull,
  Strip: PartStrip,
  State: PartState,
  Callout: PartCallout,
  Option: PartOption,
  Timeline: PartTimeline,
};
