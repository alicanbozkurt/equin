/**
 * The phone audit's in-page half: what one loaded screen gets wrong on a
 * phone, measured from the DOM as drawn. Declarations only — `phone-audit.ts`
 * runs {@link auditPage} through `page.evaluate`, so it is self-contained (no
 * import is reachable from inside it).
 */

/** The kinds of problem the audit counts, in the order they are reported. */
export const FINDING_KINDS = [
  "small-target",
  "hover-only",
  "overflow",
  "off-screen",
  "hint-anchor",
  "chrome-parity",
] as const;
export type FindingKind = (typeof FINDING_KINDS)[number];

/** What each kind means, for the summary's legend. */
export const FINDING_MEANING: Record<FindingKind, string> = {
  "small-target":
    "a control whose hit area (as hit-tested, pseudo-element extensions included) is under 44 px wide or tall",
  "hover-only":
    "a control drawn invisible at rest (opacity ≈ 0 or visibility: hidden) — on a touch screen nothing reveals it",
  overflow:
    "content running past the screen edge, neither inside a horizontal scroller nor clipped inside the screen",
  "off-screen":
    "a control outside the screen that no scroll container can bring into view",
  "hint-anchor":
    "a hint anchor a tip or tour step can point at on a laptop that has nothing on screen to point at on a phone",
  "chrome-parity":
    "a chrome action a laptop shows (the action bar, the launcher's lines, the chips) that the phone's ⋯ menu and its sheets do not offer, or a control hand-written in desktop chrome outside any chrome region",
};

/** The colour each kind is outlined in on the annotated screenshot. */
export const FINDING_COLOR: Record<FindingKind, string> = {
  "small-target": "#ff2d55",
  "hover-only": "#af52de",
  overflow: "#ff9500",
  "off-screen": "#007aff",
  "hint-anchor": "#34c759",
  "chrome-parity": "#5856d6",
};

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Finding {
  kind: FindingKind;
  /** What the control is: its accessible name or text, else its tag. */
  label: string;
  /** A short tag.class path to find it in the DOM. */
  path: string;
  /** The measurement that put it here. */
  detail: string;
  box: Box;
}

export interface PageAudit {
  viewport: { w: number; h: number };
  /** Controls looked at (rendered, enabled, not inert or aria-hidden). */
  controls: number;
  /** How far the document itself scrolls sideways past the screen (0: not at all). */
  documentOverflowPx: number;
  findings: Finding[];
}

/** Per hint anchor id: whether some element registered under it is on screen. */
export type AnchorPresence = Record<string, boolean>;

/** The minimum hit area a finger needs (Apple HIG 44 pt, WCAG 2.5.5). */
export const MIN_TARGET_PX = 44;

/**
 * The hint anchors on the page (by anchor id: a family's rows are one anchor)
 * and whether each has an element on screen
 * (rendered, not transparent, its centre inside the viewport). `attr` is the
 * hints engine's `HINT_ANCHOR_ATTR`.
 */
export function anchorPresence(attr: string): AnchorPresence {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const out: AnchorPresence = {};
  for (const el of document.querySelectorAll<HTMLElement>(`[${attr}]`)) {
    const ids = JSON.parse(el.getAttribute(attr) ?? "[]") as string[];
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const shown =
      el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
      r.width > 0 &&
      r.height > 0 &&
      cx >= 0 &&
      cx <= vw &&
      cy >= 0 &&
      cy <= vh;
    for (const id of ids) out[id] = (out[id] ?? false) || shown;
  }
  return out;
}

/**
 * Audits the screen as it is drawn now. `exclude` is a selector whose subtree
 * is not the app's (the hints engine's tip card).
 */
export function auditPage(opts: {
  minTarget: number;
  exclude: string;
}): PageAudit {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const findings: Finding[] = [];
  const box = (r: DOMRect): Box => ({
    x: Math.round(r.left),
    y: Math.round(r.top),
    w: Math.round(r.width),
    h: Math.round(r.height),
  });
  const pathOf = (el: Element): string => {
    const parts: string[] = [];
    let cur: Element | null = el;
    for (let i = 0; cur && cur !== document.body && i < 3; i++) {
      const cls = [...cur.classList]
        .filter((c) => !c.includes(":") && !c.includes("["))
        .slice(0, 2);
      parts.unshift(
        cur.tagName.toLowerCase() + (cls.length ? `.${cls.join(".")}` : ""),
      );
      cur = cur.parentElement;
    }
    return parts.join(" > ");
  };
  const labelOf = (el: Element): string => {
    const named =
      el.getAttribute("aria-label") ??
      el.getAttribute("title") ??
      el.getAttribute("placeholder") ??
      (el.getAttribute("aria-labelledby")
        ? document.getElementById(el.getAttribute("aria-labelledby")!)
            ?.textContent
        : null) ??
      (el as HTMLElement).innerText;
    const text = (named ?? "").replace(/\s+/g, " ").trim().slice(0, 48);
    const role = el.getAttribute("role") ?? el.tagName.toLowerCase();
    return text ? `${role} "${text}"` : role;
  };
  const style = (el: Element) => getComputedStyle(el);
  const effectiveOpacity = (el: Element): number => {
    let o = 1;
    for (let cur: Element | null = el; cur; cur = cur.parentElement)
      o *= Number(style(cur).opacity);
    return o;
  };
  const scrolls = (el: Element, axis: "x" | "y"): boolean => {
    const s = style(el);
    const ov = axis === "x" ? s.overflowX : s.overflowY;
    if (!["auto", "scroll", "overlay"].includes(ov)) return false;
    return axis === "x"
      ? el.scrollWidth > el.clientWidth + 1
      : el.scrollHeight > el.clientHeight + 1;
  };
  const docScrolls = (axis: "x" | "y"): boolean => {
    const root = document.scrollingElement ?? document.documentElement;
    const s = style(document.documentElement);
    const b = style(document.body);
    const ov =
      axis === "x" ? [s.overflowX, b.overflowX] : [s.overflowY, b.overflowY];
    if (ov.some((o) => o === "hidden" || o === "clip")) return false;
    return axis === "x"
      ? root.scrollWidth > vw + 1
      : root.scrollHeight > vh + 1;
  };
  // Below the screen inside a sheet standing on the bottom edge under its
  // full height (ui-kit's `DetentSheet`, `data-detent-sheet`): a finger
  // raising the sheet brings it in, as a scroller would.
  const raisedIntoView = (el: Element, r: DOMRect, vh: number): boolean =>
    r.top > vh - 1 &&
    el.closest('[data-detent-sheet]:not([data-detent="full"])') !== null;
  /** Whether a scroll container (or the document) can bring `el` in along `axis`. */
  const reachableByScroll = (el: Element, axis: "x" | "y"): boolean => {
    for (let cur = el.parentElement; cur; cur = cur.parentElement) {
      if (cur === document.body || cur === document.documentElement) break;
      if (scrolls(cur, axis)) return true;
      if (style(cur).position === "fixed") return false;
    }
    return docScrolls(axis);
  };

  // ── Hover reveals ──────────────────────────────────────────────────────
  // Every style rule with a `:hover` in its selector that sets what hides a
  // control (opacity, visibility, pointer-events), its selector with the
  // `:hover`s dropped: an element matching one is revealed by hovering it or
  // an ancestor. Read from every grouping rule whatever its condition — an
  // `@media (hover: hover)` wrapper is exactly the reveal a phone never gets.
  const revealSelectors: string[] = [];
  const collect = (rules: CSSRuleList, parent: string | null): void => {
    for (const rule of rules) {
      if (rule instanceof CSSStyleRule) {
        const sel =
          parent === null
            ? rule.selectorText
            : rule.selectorText.includes("&")
              ? rule.selectorText.replaceAll("&", `:is(${parent})`)
              : `:is(${parent}) ${rule.selectorText}`;
        const st = rule.style;
        if (
          sel.includes(":hover") &&
          (st.getPropertyValue("opacity") ||
            st.getPropertyValue("visibility") ||
            st.getPropertyValue("pointer-events"))
        )
          revealSelectors.push(sel.replaceAll(":hover", ""));
        if (rule.cssRules.length > 0) collect(rule.cssRules, sel);
      } else if ("cssRules" in rule) {
        collect((rule as CSSGroupingRule).cssRules, parent);
      }
    }
  };
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch (err) {
      // A cross-origin sheet (the map's) refuses to be read: not ours.
      if (err instanceof DOMException && err.name === "SecurityError") continue;
      throw err;
    }
    collect(rules, null);
  }
  /** Whether `el` itself hides (not just inherits it from above). */
  const hidesItself = (el: Element): boolean => {
    const s = style(el);
    if (Number(s.opacity) < 0.1) return true;
    const parent = el.parentElement;
    return (
      s.visibility === "hidden" &&
      (parent === null || style(parent).visibility !== "hidden")
    );
  };
  /**
   * Whether a `:hover` rule reveals `el`: one matches an element that does
   * the hiding — `el` or the ancestor at opacity 0. A hover style on a
   * visible element (a button's `hover:opacity-80` inside a closed sheet) is
   * not what hides it, so it is not tested.
   */
  const hoverReveals = (el: Element): boolean => {
    for (let cur: Element | null = el; cur; cur = cur.parentElement) {
      if (!hidesItself(cur)) continue;
      for (const sel of revealSelectors) {
        try {
          if (cur.matches(sel)) return true;
        } catch (err) {
          // A selector left invalid once `:hover` is dropped (`:is()` of
          // nothing): it reveals nothing.
          if (!(err instanceof DOMException && err.name === "SyntaxError"))
            throw err;
        }
      }
    }
    return false;
  };

  // ── Controls ───────────────────────────────────────────────────────────
  const CONTROL = [
    "a[href]",
    "button",
    "input:not([type=hidden])",
    "select",
    "textarea",
    "summary",
    ...[
      "button",
      "link",
      "menuitem",
      "menuitemcheckbox",
      "menuitemradio",
      "tab",
      "checkbox",
      "radio",
      "switch",
      "option",
      "slider",
      "combobox",
      "treeitem",
      "spinbutton",
    ].map((r) => `[role=${r}]`),
  ].join(",");
  let controls = 0;
  for (const el of document.querySelectorAll<HTMLElement>(CONTROL)) {
    if (opts.exclude && el.closest(opts.exclude)) continue;
    if (el.matches(":disabled") || el.getAttribute("aria-disabled") === "true")
      continue;
    if (el.closest("[inert], [aria-hidden=true]")) continue;
    // No box at all (display: none here or above): not drawn, not a finding.
    if (!el.checkVisibility()) continue;
    const r = el.getBoundingClientRect();
    // Visually hidden (sr-only) — for screen readers by design.
    if (r.width <= 1 || r.height <= 1) continue;
    const hidden =
      style(el).visibility === "hidden" || effectiveOpacity(el) < 0.1;
    const revealedByHover = hidden && hoverReveals(el);
    // Invisible AND untappable with no hover rule to bring it back: a closed
    // layer kept mounted (a sheet at opacity 0 under `pointer-events: none`),
    // neither a control nor a finding.
    if (hidden && !revealedByHover && style(el).pointerEvents === "none")
      continue;
    if (!hidden && style(el).pointerEvents === "none") continue;
    controls++;

    if (hidden) {
      const how =
        style(el).visibility === "hidden"
          ? "visibility: hidden"
          : `opacity ${effectiveOpacity(el).toFixed(2)}`;
      findings.push({
        kind: "hover-only",
        label: labelOf(el),
        path: pathOf(el),
        detail: revealedByHover
          ? `${how} at rest, a :hover rule reveals it`
          : `${how} at rest, tappable but unseen`,
        box: box(r),
      });
      continue;
    }

    const outX = r.left < -1 || r.right > vw + 1;
    const outY = r.top < -1 || r.bottom > vh + 1;
    if (
      (outX && !reachableByScroll(el, "x")) ||
      (outY && !reachableByScroll(el, "y") && !raisedIntoView(el, r, vh))
    ) {
      findings.push({
        kind: "off-screen",
        label: labelOf(el),
        path: pathOf(el),
        detail: `at ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}×${Math.round(r.height)} on a ${vw}×${vh} screen, no scroller brings it in`,
        box: box(r),
      });
      continue;
    }

    // Hit area: from the centre outwards, the run of points that hit-test
    // to this control — what a finger actually lands on (a pseudo-element
    // extension counts, a neighbour on top does not).
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    if (cx < 0 || cx > vw || cy < 0 || cy > vh) continue;
    const hits = (x: number, y: number): boolean => {
      if (x < 0 || x >= vw || y < 0 || y >= vh) return false;
      const at = document.elementFromPoint(x, y);
      return at !== null && el.contains(at);
    };
    // Covered at its centre (a dialog over it, a scrim): not tappable now,
    // so not a size finding.
    if (!hits(cx, cy)) continue;
    // A link inline in running text is exempt (WCAG 2.5.8's inline exception).
    if (
      el.tagName === "A" &&
      style(el).display === "inline" &&
      (el.parentElement?.innerText.length ?? 0) > el.innerText.length + 10
    )
      continue;
    const reach = (dx: number, dy: number): number => {
      const limit = opts.minTarget;
      let d = 0;
      while (d < limit && hits(cx + dx * (d + 1), cy + dy * (d + 1))) d++;
      return d;
    };
    // The scan stops at minTarget each way: a run that reached it on both
    // sides is "at least", shown as the box's own size.
    const dim = (hit: number, size: number): string =>
      hit >= 2 * opts.minTarget + 1 ? `${Math.round(size)}` : `${hit}`;
    const hitW = reach(-1, 0) + reach(1, 0) + 1;
    const hitH = reach(0, -1) + reach(0, 1) + 1;
    if (hitW < opts.minTarget || hitH < opts.minTarget) {
      findings.push({
        kind: "small-target",
        label: labelOf(el),
        path: pathOf(el),
        detail: `hit ${dim(hitW, r.width)}×${dim(hitH, r.height)} px (box ${Math.round(r.width)}×${Math.round(r.height)})`,
        box: box(r),
      });
    }
  }

  // ── Overflow ───────────────────────────────────────────────────────────
  const root = document.scrollingElement ?? document.documentElement;
  const documentOverflowPx = Math.max(0, root.scrollWidth - vw);
  /** The side `el` runs past the screen on, or null when its run is contained. */
  const runsPast = (el: Element, r: DOMRect): "left" | "right" | null => {
    const side = r.right > vw + 1 ? "right" : r.left < -1 ? "left" : null;
    if (side === null) return null;
    // Taken out of flow on the way up: placed past a clip on purpose (map
    // tiles, a carousel's next slide, an off-canvas measurer), not pushed
    // there by its content.
    let placed = style(el).position === "absolute";
    for (let cur = el.parentElement; cur; cur = cur.parentElement) {
      if (cur === document.body || cur === document.documentElement) break;
      const s = style(cur);
      if (s.position === "fixed") break;
      // A scroller that really scrolls sideways brings it in. A vertical one
      // computes `overflow-x: auto` too, but clips like a hidden one.
      if (scrolls(cur, "x")) return null;
      if (s.overflowX !== "visible") {
        if (placed) return null;
        const cr = cur.getBoundingClientRect();
        // Clipped inside the screen: cut at a box edge, not the screen's.
        if (side === "right" && cr.right <= vw - 1) return null;
        if (side === "left" && cr.left >= 1) return null;
      }
      if (s.position === "absolute") placed = true;
    }
    return side;
  };
  const overflowing = new Set<Element>();
  // Siblings running past together (a table's rows) are one layout problem:
  // one finding per parent, counting them.
  const byParent = new Map<
    Element,
    { finding: Finding; n: number; by: number }
  >();
  for (const el of document.body.querySelectorAll("*")) {
    if (opts.exclude && el.closest(opts.exclude)) continue;
    if (el.closest("[inert], [aria-hidden=true]")) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.right <= vw + 1 && r.left >= -1) continue;
    if (
      !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })
    )
      continue;
    // Wholly off the screen vertically: not visible, so not "running past".
    if (r.bottom <= 0 || r.top >= vh) continue;
    const side = runsPast(el, r);
    if (side === null) continue;
    overflowing.add(el);
    const parent = el.parentElement;
    // Only the outermost element of an overflowing subtree is reported.
    if (parent && overflowing.has(parent)) continue;
    const by = side === "right" ? r.right - vw : -r.left;
    const seen = parent ? byParent.get(parent) : undefined;
    if (seen) {
      seen.n++;
      seen.by = Math.max(seen.by, by);
      seen.finding.detail = `${seen.n} siblings run up to ${Math.round(seen.by)} px past the ${side} edge`;
      continue;
    }
    const finding: Finding = {
      kind: "overflow",
      label: labelOf(el),
      path: pathOf(el),
      detail: `runs ${Math.round(by)} px past the ${side} edge (box ${Math.round(r.left)}…${Math.round(r.right)})`,
      box: box(r),
    };
    findings.push(finding);
    if (parent) byParent.set(parent, { finding, n: 1, by });
  }

  return { viewport: { w: vw, h: vh }, controls, documentOverflowPx, findings };
}

/**
 * Draws each finding's outline over the page (fixed, above everything, not
 * hit-testable) under the id `overlayId`, for the annotated screenshot.
 */
export function drawFindings(arg: {
  findings: Finding[];
  colors: Record<string, string>;
  overlayId: string;
}): void {
  const layer = document.createElement("div");
  layer.id = arg.overlayId;
  layer.style.cssText =
    "position:fixed;inset:0;pointer-events:none;z-index:2147483647;";
  for (const f of arg.findings) {
    const color = arg.colors[f.kind] ?? "red";
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // Clamp to the screen so an off-screen box still shows an edge marker.
    const x = Math.max(0, Math.min(f.box.x, vw - 4));
    const y = Math.max(0, Math.min(f.box.y, vh - 4));
    const w = Math.max(4, Math.min(f.box.x + f.box.w, vw) - x);
    const h = Math.max(4, Math.min(f.box.y + f.box.h, vh) - y);
    const div = document.createElement("div");
    div.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;outline:2px solid ${color};outline-offset:-1px;background:${color}22;`;
    layer.appendChild(div);
  }
  document.body.appendChild(layer);
}
