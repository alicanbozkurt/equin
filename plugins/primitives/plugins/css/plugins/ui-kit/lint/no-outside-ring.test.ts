/**
 * Tests for the `no-outside-ring` lint rule. Run with `./equin test`.
 *
 * The rule reports a ring / outline width drawn outside the box — a focus
 * indicator or a state mark a clipping ancestor cuts. Locked in: every focus
 * variant spelling trips as `focusHalo` (arbitrary ones too), and an
 * unconditional or state-variant ring as `stateHalo` (the browser recording's
 * failed-step `ring-2`); reached through `cn()` or a hoisted const; zero widths,
 * colours, `outline-none`, inset rings / outlines and the app's own
 * `focus-ring` / `focus-border` / `state-ring` utilities pass.
 */
import {
  createRuleTester,
  lintToolkit,
} from "@plugins/framework/plugins/tooling/plugins/lint/core/testing";
import buildRule from "./no-outside-ring";

const rule = buildRule(lintToolkit);

const ruleTester = createRuleTester({ jsx: true });

ruleTester.run("no-outside-ring", rule, {
  valid: [
    { code: `const el = <button className="focus-ring" />;` },
    { code: `const el = <div className="focus-ring-within rounded-md" />;` },
    { code: `const el = <div className="focus-border-within border" />;` },
    {
      code: `const el = <input className="outline-none focus-visible:ring-0" />;`,
    },
    {
      code: `const el = <input className="focus:outline-none focus:outline-0" />;`,
    },
    {
      code: `const el = <div className="focus-visible:ring-ring focus:border-primary" />;`,
    },
    { code: `const el = <div className="state-ring outline-primary" />;` },
    {
      code: `const el = <div className="state-ring-thin outline-border hover:outline-primary" />;`,
    },
    { code: `const el = <div className="inset-ring inset-ring-border" />;` },
    { code: `const el = <div className="ring-1 ring-inset ring-primary" />;` },
    { code: `const el = <div className="outline-2 -outline-offset-2" />;` },
    {
      code: `const c = cn(buttonVariants({ variant: "outline" }), "gap-xs");`,
    },
    { code: `const s = "ring-2";` },
  ],
  invalid: [
    {
      code: `const el = <div className="rounded-card focus-within:ring-2 focus-within:ring-ring" />;`,
      errors: [{ messageId: "focusHalo" }],
    },
    {
      code: `const el = <textarea className="focus:outline-none focus:ring-1" />;`,
      errors: [{ messageId: "focusHalo" }],
    },
    {
      code: `const el = <div className="focus-visible:ring-[3px]" />;`,
      errors: [{ messageId: "focusHalo" }],
    },
    {
      code: `const el = <div className="focus-visible:ring-offset-2" />;`,
      errors: [{ messageId: "focusHalo" }],
    },
    {
      code: `const el = <div className="hover:scale-105 focus-visible:outline-2" />;`,
      errors: [{ messageId: "focusHalo" }],
    },
    {
      code: `const el = <div className="has-[:focus-visible]:ring-2" />;`,
      errors: [{ messageId: "focusHalo" }],
    },
    {
      code: `const el = <div className="dark:focus-visible:!ring-2" />;`,
      errors: [{ messageId: "focusHalo" }],
    },
    {
      code: `const C = "focus-visible:ring-2"; const el = <button className={C} />;`,
      errors: [{ messageId: "focusHalo" }],
    },
    {
      code: `const el = <span className={failed ? "rounded-md ring-2 ring-destructive" : undefined} />;`,
      errors: [{ messageId: "stateHalo" }],
    },
    {
      code: `const el = <div className="aria-pressed:ring-2 aria-pressed:ring-primary" />;`,
      errors: [{ messageId: "stateHalo" }],
    },
    {
      code: `const el = <div className="ring-offset-2 ring-offset-background" />;`,
      errors: [{ messageId: "stateHalo" }],
    },
    {
      code: `const el = <div className="outline-2 outline-offset-1 outline-foreground" />;`,
      errors: [{ messageId: "stateHalo" }],
    },
    {
      code: `const c = cn("rounded-md", selected && "ring-2 ring-primary");`,
      errors: [{ messageId: "stateHalo" }],
    },
  ],
});
