import { lintRuleCreator } from "@plugins/framework/plugins/tooling/plugins/lint/core";
import type { TSESTree } from "@typescript-eslint/utils";
import type { LintToolkit } from "@plugins/framework/plugins/tooling/plugins/lint/core";

const createRule = lintRuleCreator(import.meta.url);

/**
 * Feature code writes no spacing
 * (research/2026-11-27-global-surface-parts.md, "Enforcement").
 *
 * Where a thing sits in a surface is the surface's and its parts'
 * (`primitives/css/surface-parts`): a part cannot state an inset, and content
 * the parts do not know lands on the region's `text` edge by doing nothing.
 * So outside `plugins/primitives` and `plugins/ui` (which exempt themselves:
 * they are where spacing is owned), a file states no inset of its own:
 *
 *   - no padding class (`p-*`, `px-*`, `pl-*`, …, any value: `px-md`,
 *     `p-card`, `px-chrome`);
 *   - no margin class (`m-*`, `mx-auto`, `-mt-2`, the `my-flow-*` roles) and
 *     no `space-x-*` / `space-y-*`;
 *   - no `rail-*` class: the rail is a private detail of primitives;
 *   - no `<Inset>`, no `insetClass()` / `railClass()`;
 *   - no `padding*` / `margin*` key in a `style` object.
 *
 * NOT seen, each a known way an inset still gets written: a class that pads
 * without a padding name (the control panel's `cp-*`, `menu-field`); a
 * spacing prop of a primitive (`<Card padding>`, `<PopoverContent padding>`,
 * `<PaneChrome inset>` — those props go when their primitive moves onto
 * parts); a `style` object that is not written inline; a class built from a
 * template. A per-site `eslint-disable` of this rule is not counted anywhere
 * either.
 *
 * `gap` is not spacing in this sense: it has one owner by construction (the
 * container) and stays (`<Stack gap>`, `gap-*`).
 *
 * Padding in a plugin's own `.css` file is the same rule, held by the check
 * `surface-parts:no-spacing-in-feature-css` (ESLint does not read CSS).
 *
 * No flaw: a host element's `className` is a string TSX cannot type, so what
 * feature code may not write there is linted rather than designed away. The
 * parts themselves are the designed-away half: they take no `className`.
 *
 * Three ways through, in order of preference: build the screen from parts; a
 * shape the parts lack is a component of its own declared a local part in the
 * plugin's `exempt/index.ts` (`kind: "local-part"`); an app not migrated yet
 * carries one `kind: "debt"` entry for its whole directory, which a check
 * keeps from growing (`surface-parts:debt-only-shrinks`).
 */
const PAD = /^p(?:[xytrblse]|bs|be)?-./;
const MARGIN = /^-?m(?:[xytrblse]|bs|be)?-./;
/** An arbitrary property: `[padding:4px]`, `[margin-inline:auto]`. */
const ARBITRARY = /(?:^|:)\[(?:padding|margin)[a-z-]*:/;
const SPACE = /^-?space-[xy]-./;
const RAIL = /^rail-./;

/** `padding`, `paddingInline`, `marginTop`, `padding-left`, … as an object key. */
const STYLE_KEY = /^(?:padding|margin)(?:$|[A-Z-])/;

const SPACING_CALLS = new Set(["insetClass", "railClass"]);

function kindOf(token: string): string | null {
  if (PAD.test(token)) return "a padding class";
  if (MARGIN.test(token)) return "a margin class";
  if (SPACE.test(token)) return "a space-between class";
  if (RAIL.test(token)) return "a rail class";
  return null;
}

function keyName(key: TSESTree.Property["key"]): string | null {
  if (key.type === "Identifier") return key.name;
  if (key.type === "Literal" && typeof key.value === "string") return key.value;
  return null;
}

export default function buildRule({
  collectTokens,
  baseClass,
  CLASS_ATTRS,
  CLASS_BUILDERS,
}: LintToolkit) {
  return createRule({
    name: "no-spacing-in-feature",
    meta: {
      type: "problem",
      docs: {
        description:
          "Feature code states no inset: no padding or margin class, no rail-* class, no <Inset>, no insetClass()/railClass(), no padding/margin in a style object. Surfaces and parts (primitives/css/surface-parts) own where things sit.",
      },
      schema: [],
      messages: {
        spacing:
          '`{{what}}` is {{kind}}: feature code states no inset. Build the screen from surface parts (`Part` from @plugins/primitives/plugins/css/plugins/surface-parts/web: `Part.Pane` / `Part.Panel` / `Part.Card` own the body\'s inset and bars; `Part.Section`, `Rows` / `Row`, `Facts`, `Rule`, `Full`, `Strip`, `State`, `Callout`, `Disclosure`, `Option`, `Timeline` each sit on one edge) — content the parts do not know lands on the text edge by doing nothing, and space between blocks is the container\'s `gap`. A shape the parts lack is a component of its own, declared a local part in this plugin\'s exempt/index.ts (`kind: "local-part"`, `part: "<Name>"`). Recipes to copy: the `surface-parts/recipe-*` exhibits. See plugins/primitives/plugins/css/plugins/surface-parts/CLAUDE.md.',
      },
    },
    defaultOptions: [],
    create(context) {
      function report(node: TSESTree.Node, what: string, kind: string) {
        context.report({ node, messageId: "spacing", data: { what, kind } });
      }

      function checkTokens(node: TSESTree.Node, tokens: Set<string>) {
        for (const token of tokens) {
          // Read on the whole token: the base-class split cuts an arbitrary
          // property at its own colon.
          if (ARBITRARY.test(token)) {
            report(node, token, "an arbitrary padding or margin property");
            continue;
          }
          const c = baseClass(token);
          const kind = kindOf(c);
          if (kind !== null) report(node, c, kind);
        }
      }

      return {
        JSXAttribute(node) {
          if (node.name.type !== "JSXIdentifier") return;
          if (CLASS_ATTRS.test(node.name.name)) {
            const tokens = new Set<string>();
            collectTokens(context.sourceCode, node.value, tokens);
            checkTokens(node, tokens);
            return;
          }
          if (
            node.name.name === "style" &&
            node.value?.type === "JSXExpressionContainer" &&
            node.value.expression.type === "ObjectExpression"
          ) {
            for (const prop of node.value.expression.properties) {
              if (prop.type !== "Property") continue;
              const name = keyName(prop.key);
              if (name !== null && STYLE_KEY.test(name)) {
                report(prop, name, "an inset in a style object");
              }
            }
          }
        },
        JSXOpeningElement(node) {
          const name =
            node.name.type === "JSXIdentifier"
              ? node.name.name
              : node.name.type === "JSXMemberExpression"
                ? node.name.property.name
                : null;
          if (name === "Inset") report(node, "<Inset>", "a padding box");
        },
        CallExpression(node: TSESTree.CallExpression) {
          const called =
            node.callee.type === "Identifier"
              ? node.callee.name
              : node.callee.type === "MemberExpression" &&
                  node.callee.property.type === "Identifier"
                ? node.callee.property.name
                : null;
          if (called !== null && SPACING_CALLS.has(called)) {
            report(node, `${called}()`, "a padding class helper");
            return;
          }
          if (node.callee.type !== "Identifier") return;
          if (!CLASS_BUILDERS.has(node.callee.name)) return;
          // Inside a class attribute the attribute's own walk already read
          // this call's tokens.
          for (
            let p: TSESTree.Node | undefined = node.parent;
            p != null;
            p = p.parent
          ) {
            if (
              p.type === "JSXAttribute" &&
              p.name.type === "JSXIdentifier" &&
              CLASS_ATTRS.test(p.name.name)
            )
              return;
          }
          const tokens = new Set<string>();
          for (const arg of node.arguments)
            collectTokens(context.sourceCode, arg, tokens);
          checkTokens(node, tokens);
        },
      };
    },
  });
}
