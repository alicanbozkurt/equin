/**
 * Tests for `no-hover-only-reveal`: a class set hidden at rest and shown only
 * on hover is refused; one that also says what touch shows passes.
 */

import {
  createRuleTester,
  lintToolkit,
} from "@plugins/framework/plugins/tooling/plugins/lint/core/testing";
import buildRule from "./no-hover-only-reveal";

const rule = buildRule(lintToolkit);

const ruleTester = createRuleTester({ jsx: true });

ruleTester.run("no-hover-only-reveal", rule, {
  valid: [
    // Hover for style only.
    `const a = <div className="opacity-50 hover:bg-accent" />;`,
    // A reveal with its touch path, pointer events included.
    `const a = <div className="opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto touch:opacity-100 touch:pointer-events-auto" />;`,
    `const a = <div className="opacity-0 group-hover:opacity-100 touch:opacity-100" />;`,
    `const a = <div className={cn("invisible", "group-hover/row:visible touch:visible")} />;`,
    // A reveal on focus or a data state is not hover.
    `const a = <div className="opacity-0 group-focus-within:opacity-100" />;`,
    `const a = <div className="invisible group-data-highlighted/menu-row:visible" />;`,
    // Hidden by a breakpoint, not by hover.
    `const a = <div className="hidden md:flex hover:bg-muted" />;`,
    // The anchored hide (hidden only while NOT hovered) is no rest-state hide.
    `const a = <div className="group-[:not(:hover)]/x:opacity-0" />;`,
    // Decoration: never clickable, shown or not.
    `const a = <div className="pointer-events-none opacity-0 group-hover/x:opacity-100" />;`,
  ],
  invalid: [
    {
      code: `const a = <div className="opacity-0 group-hover:opacity-100" />;`,
      errors: [{ messageId: "hoverOnly" }],
    },
    {
      code: `const a = <div className="opacity-0 pointer-events-none group-hover/x:opacity-100 group-hover/x:pointer-events-auto" />;`,
      errors: [{ messageId: "hoverOnly" }],
    },
    {
      code: `const a = <div className="hidden group-hover:flex" />;`,
      errors: [{ messageId: "hoverOnly" }],
    },
    {
      code: `const a = <div className="invisible hover:visible" />;`,
      errors: [{ messageId: "hoverOnly" }],
    },
    {
      code: `const a = <div className="opacity-0 [&:hover]:opacity-100" />;`,
      errors: [{ messageId: "hoverOnly" }],
    },
    // Hoisted into a const, read through the walk.
    {
      code: `const R = "opacity-0 group-hover:opacity-100"; const a = <div className={cn(R, x && "p-1")} />;`,
      errors: [{ messageId: "hoverOnly" }],
    },
    // A top-level builder call outside JSX.
    {
      code: `const c = cn("opacity-0", "peer-hover:opacity-100");`,
      errors: [{ messageId: "hoverOnly" }],
    },
    // A touch class that undoes a different hide is no touch path.
    {
      code: `const a = <div className="hidden group-hover:flex touch:opacity-100" />;`,
      errors: [{ messageId: "hoverOnly" }],
    },
    // Shown on touch but left unpressable.
    {
      code: `const a = <div className="opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto touch:opacity-100" />;`,
      errors: [{ messageId: "hoverOnly" }],
    },
  ],
});
