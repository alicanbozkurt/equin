import { describe, expect, test } from "bun:test";
import { htmlVisibleText } from "./visible-text";

describe("the text a reader sees of an HTML document", () => {
  test("an inline element adds nothing: a link split into spans stays whole", () => {
    // Cal.com's Meet link, as its booking mail writes it (2026-12-04).
    expect(
      htmlVisibleText(
        '<p>Where</p><p><a href="x">https://me<span>et.google.</span>com/pqu-<span>wp</span>vp-anf</a></p>',
      ),
    ).toBe("Where\nhttps://meet.google.com/pqu-wpvp-anf");
  });
  test("a line per block, cells of a row joined, whitespace collapsed", () => {
    expect(
      htmlVisibleText(
        "<div>When</div><table><tr><td>Tuesday,\n   December 8</td><td>12:00 -&nbsp;12:30</td></tr></table>Line<br>break",
      ),
    ).toBe("When\nTuesday, December 8 12:00 - 12:30\nLine\nbreak");
  });
  test("what is never shown is dropped: head, style, script, hidden elements", () => {
    expect(
      htmlVisibleText(
        `<html><head><title>T</title><style>p{}</style></head><body>
         <div style="display:none;max-height:0">preheader &#847;&zwnj;&nbsp;&#847;</div>
         <span style="font-size: 0px">tiny</span><span style="FONT-SIZE:0.9em">small</span>
         <div hidden>h</div><p style="mso-hide:all">mso</p><script>x()</script>
         <p>Shown</p></body></html>`,
      ),
    ).toBe("small\nShown");
  });
  test("invisible padding characters are removed", () => {
    expect(htmlVisibleText("<p>20% off ͏ ͏ ​­</p>")).toBe("20% off");
  });
  test("an element closing an inner one left open, and skip", () => {
    expect(
      htmlVisibleText(
        '<div>Reply</div><div class="gmail_quote"><div>On Mon, Bob wrote:</div><blockquote>old</blockquote></div><div>after',
        {
          skip: (el) =>
            el.name === "blockquote" ||
            (el.attr("class") ?? "").split(/\s+/).includes("gmail_quote"),
        },
      ),
    ).toBe("Reply\nafter");
    expect(
      htmlVisibleText('<div style="display:none"><p>a<td>b</div><p>c</p>'),
    ).toBe("c");
  });
  test("entities decoded exactly once, no blank lines", () => {
    expect(
      htmlVisibleText("<p>A &amp;amp; B</p><p></p><p> </p><div></div><p>C</p>"),
    ).toBe("A &amp; B\nC");
  });
});
