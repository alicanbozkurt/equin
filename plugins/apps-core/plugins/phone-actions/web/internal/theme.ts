import { both, extendFixedTheme } from "@plugins/ui/plugins/theme-engine/core";
import { fixedThemeScope } from "@plugins/primitives/plugins/css/plugins/ui-kit/core";
import { colorPaletteGroup } from "@plugins/ui/plugins/tokens/plugins/color-palette/core";
import { chromeTheme } from "@plugins/apps-core/plugins/chrome-theme/web";

/**
 * The phone action button's look: the app chrome's graphite with the mock's
 * accent (`proto-1794375712-lso8wv`, `--accent: #7c9cff` periwinkle, glyph
 * `#0d0f12`) as its primary, and its 60% black scrim (`#0009`) behind the
 * open menu and the sheets. A fixed theme rather than a sub-theme over the
 * chrome: the sheets it opens are popups, and a popup keeps a fixed theme
 * (a sub-theme stops at the button's edge).
 */
export const phoneActionsTheme = extendFixedTheme(chromeTheme, {
  id: "phone-actions",
  label: "Phone action button",
  fragments: [
    colorPaletteGroup.fragment(
      both({
        primary: "oklch(0.7122 0.1492 268.88)", // #7c9cff
        primaryForeground: "oklch(0.1676 0.0071 258.37)", // #0d0f12
        scrim: "oklch(0 0 0 / 0.6)",
      }),
    ),
  ],
});

/** The scope the button, its menu and its sheets wear. */
export const phoneActionsThemeScope = fixedThemeScope(phoneActionsTheme);
