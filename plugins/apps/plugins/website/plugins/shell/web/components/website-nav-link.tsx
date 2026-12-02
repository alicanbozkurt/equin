import type { ComponentProps, ReactNode } from "react";
import { Button, cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { usePanelInline } from "@plugins/primitives/plugins/adaptive-bar/web";
import {
  useActionForm,
  type ShrinkLadder,
} from "@plugins/primitives/plugins/action-presentation/plugins/action-form/web";
import { linkPlacement } from "@plugins/apps/plugins/deploy/plugins/analytics/plugins/collect/core";
import "./website-nav.css";

/**
 * Where a header entry sits, for the analytics' link clicks: the header row,
 * or the ☰ menu (a popover, outside the header's own box).
 */
const IN_HEADER = linkPlacement("header");
const IN_MENU = linkPlacement("menu");

/**
 * Everything in the header a reader navigates BY — the pages, the Learn menu,
 * the download, the source and community links — leaves the row together (one
 * cohort): on a phone the header is the wordmark, the two actions and the ☰,
 * and the ☰ holds the whole site. A menu with half the pages, beside a row
 * holding the other half, reads as two broken navigations. The two actions
 * (the demo and Wish) are not in it: they are what the site asks a reader to
 * do, so they stay in the row while there is room for them
 * ({@link WEBSITE_DEMO_LADDER}, {@link WEBSITE_WISH_LADDER}).
 *
 * In the ☰ each of them is a row (`"row"`), never the inline control relocated
 * as itself: a ghost link or a pill floating in a panel is a header out of
 * place, not a menu.
 */
export const WEBSITE_NAV_LADDER: ShrinkLadder = {
  shrinksTo: ["row"],
  yields: "early",
  cohort: "website-nav",
};

/**
 * The demo's ladder: it outlasts the pages and Wish (`late`). The demo is what
 * a phone visitor can do on the spot — the real app, in this browser — while a
 * wish is a paragraph to write, so when a phone header has room for one action
 * it is the demo (asked by the user, task-1796228395-knx46u). It leaves only
 * when the wordmark, the demo and the ☰ alone no longer fit, as a ☰ row.
 */
export const WEBSITE_DEMO_LADDER: ShrinkLadder = {
  shrinksTo: ["row"],
  yields: "late",
};

/**
 * Wish's ladder: after the pages, before the demo ({@link WEBSITE_DEMO_LADDER}),
 * as a ☰ row that opens the same Wish panel.
 */
export const WEBSITE_WISH_LADDER: ShrinkLadder = {
  shrinksTo: ["row"],
  yields: "normal",
};

type ButtonProps = Omit<
  ComponentProps<typeof Button>,
  "variant" | "shape" | "children"
>;

interface NavLinkProps extends ButtonProps {
  label: string;
  /** A leading glyph, sized by the button (an `<Icon>` element). */
  icon?: ReactNode;
}

/**
 * Standard-look nav link for the shared site header. Page plugins wrap it in
 * their `WebsiteHeader` contributions so every nav entry matches.
 *
 * Two emphases, and the split is about role rather than importance: `quiet`
 * (the default) is a place on this site, and there are several of them, so they
 * must not compete with each other — they sit in the secondary grey and come up
 * to full foreground under the pointer, with no hover box: the colour change is
 * the whole affordance, as in running text. `strong` is the header's one call to
 * action — the thing the site asks a reader to DO rather than somewhere it offers
 * to take them — and there is exactly one of it, which is what earns it a filled
 * pill.
 *
 * The filled pill is the site's INVERTED fill (the foreground colour, with dark
 * type), which the site's palette carries as `secondary`; the brand accent
 * (`primary`) is reserved for identity and hover. The one exception is the pill
 * while a popup it opened is showing (`aria-expanded`, which the popover trigger
 * sets): it takes the accent fill, so the button and the panel hanging off it
 * read as one open thing.
 *
 * A third, `outline`, is an action that is not the call to action — the demo:
 * the call to action's shape (the same pill, the same height) with a hairline
 * instead of the fill, so the two read as one pair of things to do, with Wish
 * the stronger.
 *
 * Each emphasis is its own component, because they leave the row differently:
 * a `quiet` link is in the header's navigation cohort ({@link WEBSITE_NAV_LADDER})
 * and the `outline` pill leaves last ({@link WEBSITE_DEMO_LADDER}), each as a
 * row of the ☰ menu (the outline's a quieter one); the `strong` call to action
 * declares nothing here — its item (the Wish popover) declares its own ladder
 * ({@link WEBSITE_WISH_LADDER}), and a second declaration from the button
 * inside would replace that.
 */
export function WebsiteNavLink({
  emphasis = "quiet",
  ...props
}: NavLinkProps &
  MenuFormProps & {
    /**
     * `quiet` = a page of this site. `strong` = the header's one call to action.
     * `outline` = an action beside it, in its shape.
     */
    emphasis?: "quiet" | "strong" | "outline";
  }) {
  const { menu, menuIcon, current, ...link } = props;
  if (emphasis === "strong") return <StrongNavLink {...link} />;
  if (emphasis === "outline") return <OutlineNavLink {...link} />;
  return (
    <QuietNavLink menu={menu} menuIcon={menuIcon} current={current} {...link} />
  );
}

function QuietNavLink({
  label,
  icon,
  menu = "page",
  menuIcon,
  current = false,
  ...rest
}: NavLinkProps & MenuFormProps) {
  const form = useActionForm(WEBSITE_NAV_LADDER);
  if (form === "row")
    return menu === "chip" ? (
      <WebsiteMenuChip
        label={label}
        icon={menuIcon}
        current={current}
        {...(rest as MenuEntryProps)}
      />
    ) : (
      <WebsiteMenuPage
        label={label}
        current={current}
        {...(rest as MenuEntryProps)}
      />
    );
  return (
    <Button
      variant="ghost"
      className="text-muted-foreground hover:text-foreground hover:bg-transparent"
      {...IN_HEADER}
      {...rest}
    >
      {icon}
      {label}
    </Button>
  );
}

function StrongNavLink({ label, icon, ...rest }: NavLinkProps) {
  return (
    <Button
      variant="secondary"
      shape="pill"
      className="font-semibold aria-expanded:bg-primary aria-expanded:text-primary-foreground"
      {...IN_HEADER}
      {...rest}
    >
      {icon}
      {label}
    </Button>
  );
}

function OutlineNavLink({ label, icon, ...rest }: NavLinkProps) {
  const form = useActionForm(WEBSITE_DEMO_LADDER);
  if (form === "row")
    return (
      <WebsiteMenuChip
        label={label}
        icon={icon}
        {...(rest as MenuEntryProps)}
      />
    );
  return (
    // Boxed, at the trailing end beside the call to action: spaced as the
    // lead is (the menu row above keeps the menu's own inset).
    <WebsiteNavLead>
      {/* The hairline is a step brighter than the page's rules: it outlines a
          control, not a section. */}
      <Button
        variant="frame"
        shape="pill"
        className="text-foreground border-foreground/22 font-semibold"
        {...IN_HEADER}
        {...rest}
      >
        {icon}
        {label}
      </Button>
    </WebsiteNavLead>
  );
}

/**
 * A pill at the header's trailing end (the demo, then the call to action): the
 * space a word's padding gives it, on its leading side only — the call to
 * action's trailing edge is the header's, and the demo's is the gap to it.
 */
export function WebsiteNavLead({ children }: { children: ReactNode }) {
  return <div className="website-nav-lead">{children}</div>;
}

/** How a quiet link is drawn once it is in the ☰ menu. */
interface MenuFormProps {
  /**
   * `page` (the default): a page of the site, a large row of its own.
   * `chip`: a destination that is not a page to read (the download), a chip
   * in the row at the menu's foot.
   */
  menu?: "page" | "chip";
  /** The chip's glyph (`menu: "chip"`), drawn in the ☰ menu only. */
  menuIcon?: ReactNode;
  /** This link opens the page on screen: marked so in the ☰ menu. */
  current?: boolean;
}

type MenuEntryProps = Omit<ComponentProps<"button">, "children" | "className">;

/**
 * A page of the site in the header's ☰ menu: its name, large, across the
 * sheet, with a chevron at the end — the menu read as the site's table of
 * contents, at a size a thumb finds without aiming. The page on screen is
 * marked with the accent dot and a faint wash.
 */
export function WebsiteMenuPage({
  label,
  current = false,
  ...rest
}: { label: string; current?: boolean } & MenuEntryProps) {
  return (
    <button
      type="button"
      {...IN_MENU}
      {...rest}
      aria-current={current ? "page" : undefined}
      className="website-menu-page"
    >
      {label}
      <span aria-hidden className="website-menu-go">
        ›
      </span>
    </button>
  );
}

/**
 * A chip in the row at the foot of the header's ☰ menu: what is not a page to
 * read — the download, the source and the community, the demo and Wish. It
 * sits beside the other chips rather than on a line of its own
 * (`usePanelInline`). `icon` alone (no visible `label`) draws a round icon
 * chip; `strong` is the call to action, filled as the header draws it.
 */
export function WebsiteMenuChip({
  label,
  icon,
  iconOnly = false,
  strong = false,
  current = false,
  href,
  target,
  rel,
  ...rest
}: {
  label: string;
  icon?: ReactNode;
  /** Draw the icon alone; `label` then names the chip to assistive tech. */
  iconOnly?: boolean;
  strong?: boolean;
  current?: boolean;
} & Pick<ComponentProps<"a">, "href" | "target" | "rel"> &
  MenuEntryProps) {
  usePanelInline();
  const className = cn(
    "website-menu-chip",
    iconOnly && "website-menu-chip-icon",
    strong && "website-menu-chip-strong",
  );
  const content = iconOnly ? (
    icon
  ) : (
    <>
      {icon}
      {label}
    </>
  );
  // A link off the site is an anchor; everything else a button carrying the
  // link props it was handed (an in-site link opens on click).
  if (href !== undefined)
    return (
      <a
        {...IN_MENU}
        href={href}
        target={target}
        rel={rel}
        aria-label={iconOnly ? label : undefined}
        className={className}
      >
        {content}
      </a>
    );
  return (
    <button
      type="button"
      {...IN_MENU}
      {...rest}
      aria-label={iconOnly ? label : undefined}
      aria-current={current ? "page" : undefined}
      className={className}
    >
      {content}
    </button>
  );
}
