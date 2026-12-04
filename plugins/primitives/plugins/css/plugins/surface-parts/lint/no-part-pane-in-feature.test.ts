/**
 * Tests for the `no-part-pane-in-feature` lint rule. Run with `bun test`.
 *
 * The rule flags a hand-written `<Part.Pane>`: `PaneChrome layout` renders it.
 * The other surfaces, other parts and a mention in text are fine.
 */
import { createRuleTester } from "@plugins/framework/plugins/tooling/plugins/lint/core/testing";
import rule from "./no-part-pane-in-feature";

const ruleTester = createRuleTester({ jsx: true });

ruleTester.run("no-part-pane-in-feature", rule, {
  valid: [
    {
      code: `const el = <PaneChrome pane={pane} layout="flow">x</PaneChrome>;`,
    },
    { code: `const el = <Part.Panel>x</Part.Panel>;` },
    { code: `const el = <Part.Card title="A" />;` },
    { code: `const el = <Part.StandIn>x</Part.StandIn>;` },
    // Another namespace's Pane is not the surface part.
    { code: `const el = <Layout.Pane>x</Layout.Pane>;` },
    { code: `const DOC = '<Part.Pane layout="fill">';` },
  ],
  invalid: [
    {
      code: `const el = <Part.Pane layout="flow">x</Part.Pane>;`,
      errors: [{ messageId: "partPane" }],
    },
    {
      code: `const el = <PaneChrome pane={pane}><Part.Pane layout="fill">x</Part.Pane></PaneChrome>;`,
      errors: [{ messageId: "partPane" }],
    },
  ],
});
