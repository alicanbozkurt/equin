import {
  createRuleTester,
  lintToolkit,
} from "@plugins/framework/plugins/tooling/plugins/lint/core/testing";
import buildRule from "./no-rail-in-feature";

const rule = buildRule(lintToolkit);
const ruleTester = createRuleTester({ jsx: true });
const rail = [{ messageId: "rail" as const }];

ruleTester.run("no-rail-in-feature", rule, {
  valid: [
    // A surface states no rail.
    {
      code: `const el = <PaneChrome pane={p} layout="fill"><PaneMessage>x</PaneMessage></PaneChrome>;`,
    },
    // Padding is the spacing rule's, not this one's.
    { code: `const el = <div className="px-md py-sm" />;` },
    // The sidebar icon rail's variant is not a rail class.
    { code: `const el = <div className="rail:hidden" />;` },
    // A string outside a class-name context.
    { code: `const DOC = "rail-follow is banned here";` },
    // A name that merely contains the word.
    { code: `const el = <div className="guardrail-x" />;` },
  ],
  invalid: [
    { code: `const el = <div className="rail-follow" />;`, errors: rail },
    { code: `const el = <div className="rail-x-lg py-sm" />;`, errors: rail },
    { code: `const el = <div className="hover:rail-bleed" />;`, errors: rail },
    {
      code: `const el = <div className={cn("h-full", "rail-x-sm")} />;`,
      errors: rail,
    },
    {
      code: `const el = <div className="rail-sm rail-rows" />;`,
      errors: [...rail, ...rail],
    },
    {
      code: `const ROW = "rail-follow"; const el = <div className={ROW} />;`,
      errors: rail,
    },
    { code: `const c = cn("rail-document");`, errors: rail },
    { code: `const c = railClass({ rail: "md" });`, errors: rail },
    { code: `const c = kit.railClass({ x: "md" });`, errors: rail },
  ],
});
