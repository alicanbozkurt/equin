/**
 * Tests for `element-size/no-rounded-width-in-measure`: `offsetWidth` /
 * `clientWidth` reads are refused anywhere a measure reaches — the callback
 * of useResizeObserver / useResizeObserverSet and the read of afterLayout,
 * passed inline, by local name or through useCallback / useEventCallback,
 * and the same-file helpers it calls.
 */

import rule from "./no-rounded-width-in-measure";
import { createRuleTester } from "@plugins/framework/plugins/tooling/plugins/lint/core/testing";

const ruleTester = createRuleTester({ jsx: true });
const rounded = { messageId: "rounded" as const };

ruleTester.run("no-rounded-width-in-measure", rule, {
  valid: [
    // The sanctioned reads: fractional layout widths.
    `useResizeObserver(ref, () => {
       setOverflows(layoutWidthPx(probe) + beside > layoutWidthPx(lane));
     }, { beforePaint: true });`,
    `afterLayout(() => { setRoom(clientWidthPx(row)); });`,
    // One box's overflow: scrollWidth has no fractional twin.
    `useResizeObserver(ref, () => {
       setDeficit(leaf.scrollWidth - leaf.clientWidth);
       setOver(root.scrollWidth > root.clientWidth);
     });`,
    // Outside a measure: an event handler, a plain effect.
    `const onClick = () => setWidth(el.offsetWidth);`,
    `useLayoutEffect(() => { setWidth(el.clientWidth); }, []);`,
    // A helper NOT called from the measure.
    `function other() { return el.offsetWidth; }
     useResizeObserver(ref, () => setWidth(layoutWidthPx(el)));`,
    // A write is not a read.
    `afterLayout(() => () => { fake.offsetWidth = 3; });`,
    // An alias cycle ends (it names no function).
    `const a = b; const b = a; useResizeObserver(ref, a);`,
    // A computed member access is not matched.
    `useResizeObserver(ref, () => setWidth(el["offsetWidth"]));`,
  ],
  invalid: [
    // The incident (report-1796430664-d5vkzl): the DataView toolbar's views
    // strip folded when probe.offsetWidth > body.offsetWidth +
    // fill.offsetWidth — the room read 368 px unfolded, 369 px folded, and
    // the strip flipped every pass.
    {
      code: `useResizeObserver(
         [probeRef, bodyRef, fillRef],
         () => {
           const probe = probeRef.current, body = bodyRef.current, fill = fillRef.current;
           if (!probe || !body || !fill) return;
           setOverflows(probe.offsetWidth > body.offsetWidth + fill.offsetWidth + 0.5);
         },
         { beforePaint: true, deps: [enabled] },
       );`,
      errors: [rounded, rounded, rounded],
    },
    // A measure declared as a local and passed by name (row-actions' shape).
    {
      code: `function useFoldsToFit() {
         const measure = () => {
           if (!folded) unfoldedWidth.current = cluster.offsetWidth;
           setFolded(unfoldedWidth.current > anchor.offsetWidth * 0.4);
         };
         useResizeObserver(target, measure, { beforePaint: true });
       }`,
      errors: [rounded, rounded],
    },
    // Through useEventCallback, then a same-file helper it calls.
    {
      code: `function widthOf(el) { return el.clientWidth; }
         const check = useEventCallback(() => setRoom(widthOf(row)));
         useResizeObserver(ref, check);`,
      errors: [rounded],
    },
    // A function declaration passed by name, through useCallback.
    {
      code: `function measure() { setW(el.offsetWidth); }
         const cb = useCallback(measure, []);
         useResizeObserverSet(cb);`,
      errors: [rounded],
    },
    // An afterLayout read; recursion terminates on a cycle.
    {
      code: `function a() { b(); return el.clientWidth; }
         function b() { a(); }
         afterLayout(() => { setW(a()); });`,
      errors: [rounded],
    },
    // A clientWidth paired with ANOTHER box's scrollWidth is a sum of boxes.
    {
      code: `useResizeObserver(ref, () => setOver(row.scrollWidth - cell.clientWidth));`,
      errors: [rounded],
    },
  ],
});
