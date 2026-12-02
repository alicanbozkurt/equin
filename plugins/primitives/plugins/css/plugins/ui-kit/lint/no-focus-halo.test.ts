/**
 * Tests for the `no-focus-halo` lint rule. Run with `./equin test`.
 *
 * The rule reports a ring / outline width under a focus variant — a focus
 * indicator painted outside the box, which a clipping ancestor cuts. Locked
 * in: every focus variant spelling trips (arbitrary ones too), reached through
 * `cn()` or a hoisted const; zero widths, colours, `outline-none` and the
 * app's own `focus-ring` / `focus-border` utilities pass; a ring with no
 * focus variant (a selection mark) is not this rule's business.
 */
import {
  createRuleTester,
  lintToolkit,
} from "@plugins/framework/plugins/tooling/plugins/lint/core/testing";
import buildRule from "./no-focus-halo";

const rule = buildRule(lintToolkit);

const ruleTester = createRuleTester({ jsx: true });

ruleTester.run("no-focus-halo", rule, {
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
    { code: `const el = <div className="ring-2 ring-primary" />;` },
    { code: `const s = "focus-visible:ring-2";` },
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
      code: `const c = cn("rounded-md", "focus-visible:ring-2 focus-visible:ring-ring");`,
      errors: [{ messageId: "focusHalo" }],
    },
    {
      code: `const C = "focus-visible:ring-2"; const el = <button className={C} />;`,
      errors: [{ messageId: "focusHalo" }],
    },
  ],
});
