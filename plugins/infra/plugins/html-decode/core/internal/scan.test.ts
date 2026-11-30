import { describe, expect, test } from "bun:test";
import {
  replaceElementText,
  rewriteStartTag,
  rewriteStartTags,
  scanHtml,
  type ScannedElement,
} from "./scan";

function elements(html: string, name: string): ScannedElement[] {
  const out: ScannedElement[] = [];
  scanHtml(html, { elements: { [name]: (el) => out.push(el) } });
  return out;
}

function texts(html: string, name: string): string[] {
  const out: string[] = [];
  scanHtml(html, { text: { [name]: (t) => out.push(t) } });
  return out;
}

function edited(result: ReturnType<typeof rewriteStartTag>): string {
  if (result.kind !== "edited") throw new Error("expected an edit");
  return result.html;
}

describe("scanHtml", () => {
  test("reads attributes decoded once, names lower-cased, first occurrence wins", () => {
    const [el] = elements(
      `<META Name="og" CONTENT="a &amp;#x27; &#x27;b&#39;" content="second" hidden data-x=raw&amp;>`,
      "meta",
    );
    expect(el!.name).toBe("meta");
    expect(el!.attributeNames).toEqual(["name", "content", "hidden", "data-x"]);
    expect(el!.attr("content")).toBe("a &#x27; 'b'");
    expect(el!.attr("hidden")).toBe("");
    expect(el!.attr("data-x")).toBe("raw&");
    expect(el!.attr("missing")).toBeUndefined();
  });

  test("single-quoted and unquoted values", () => {
    const [el] = elements(`<html lang='en' data-a=b/ style = "x">`, "html");
    expect(el!.attr("lang")).toBe("en");
    expect(el!.attr("data-a")).toBe("b/");
    expect(el!.attr("style")).toBe("x");
  });

  test("tags inside script, style, comments and the title are not tags", () => {
    const html = `<head><title><meta name="t"></title><!-- <meta name="c"> -->
<script>const s = '<meta name="s">';</script><style>/* <meta name="st"> */</style>
<meta name="real"></head>`;
    expect(elements(html, "meta").map((m) => m.attr("name"))).toEqual(["real"]);
  });

  test("text is accumulated across references and decoded once", () => {
    expect(
      texts(`<title>a &amp; b &amp;amp; &#x27;c&#39;</title>`, "title"),
    ).toEqual(["a & b &amp; 'c'"]);
  });

  test("an empty element reports empty text; every element reports", () => {
    expect(
      texts(`<title></title><svg><title>icon</title></svg>`, "title"),
    ).toEqual(["", "icon"]);
  });

  test("script elements report in document order", () => {
    const html = `<script type="text/babel" src="a.jsx"></script><script type="module">x</script>`;
    expect(
      elements(html, "script").map((s) => [s.attr("type"), s.attr("src")]),
    ).toEqual([
      ["text/babel", "a.jsx"],
      ["module", undefined],
    ]);
  });
});

describe("rewriteStartTag", () => {
  const PAGE = `<!doctype html>\n<html\n  lang="en"  data-pane='flush'\n  STYLE="a: &quot;b;c&quot;; --x: 1" >\n<body><html data-pane="x"></html></body></html>`;

  test("rewrites in place, appends new, leaves every other byte", () => {
    const out = edited(
      rewriteStartTag(PAGE, "html", (el) => {
        expect(el.attr("style")).toBe(`a: "b;c"; --x: 1`);
        el.setAttribute("data-pane", "floating");
        el.setAttribute("data-new", "v");
        el.setAttribute("style", `a: "b;c"; --x: 2`);
      }),
    );
    expect(out).toBe(
      `<!doctype html>\n<html\n  lang="en"  data-pane="floating"\n  STYLE="a: &quot;b;c&quot;; --x: 2" data-new="v" >\n<body><html data-pane="x"></html></body></html>`,
    );
  });

  test("no edit returns the document unchanged", () => {
    expect(edited(rewriteStartTag(PAGE, "html", () => {}))).toBe(PAGE);
  });

  test("appends after the name when the tag has no attributes", () => {
    expect(
      edited(
        rewriteStartTag("<html><p>x</p></html>", "html", (el) =>
          el.setAttribute("data-a", `q"&<`),
        ),
      ),
    ).toBe(`<html data-a="q&quot;&amp;<"><p>x</p></html>`);
  });

  test("absent when the document has no such element", () => {
    expect(rewriteStartTag("<p>x</p>", "html", () => {})).toEqual({
      kind: "absent",
    });
  });
});

describe("replaceElementText", () => {
  test("replaces the first element's content, escaped; the rest untouched", () => {
    const html = `<head>\n<title>Old &amp; title</title>\n</head><svg><title>icon</title></svg>`;
    expect(replaceElementText(html, "title", `New <b> & "q"`)).toEqual({
      kind: "edited",
      html: `<head>\n<title>New &lt;b&gt; &amp; "q"</title>\n</head><svg><title>icon</title></svg>`,
    });
  });

  test("an empty element", () => {
    expect(replaceElementText("<title></title>", "title", "x")).toEqual({
      kind: "edited",
      html: "<title>x</title>",
    });
  });

  test("absent, and loud on an element with no end tag", () => {
    expect(replaceElementText("<p>x</p>", "title", "x")).toEqual({
      kind: "absent",
    });
    expect(() => replaceElementText("<div>x", "div", "y")).toThrow(
      /no <\/div>/,
    );
  });
});

describe("rewriteStartTags", () => {
  test("edits every tag of each name, leaving the rest as written", () => {
    const html = `<p><img src="a.png" alt=x><IMG SRC='b.png'></p><script><img src="no"></script><a href="h">`;
    const out = rewriteStartTags(html, {
      img: (el) => el.setAttribute("src", `/p?u=${el.attr("src")}&x`),
      a: (el) => el.setAttribute("target", "_blank"),
    });
    expect(out).toBe(
      `<p><img src="/p?u=a.png&amp;x" alt=x><IMG SRC="/p?u=b.png&amp;x"></p><script><img src="no"></script><a href="h" target="_blank">`,
    );
  });

  test("removes an attribute with the whitespace before it", () => {
    expect(
      rewriteStartTags(`<meta http-equiv="refresh" content="0"><b>`, {
        meta: (el) => el.removeAttribute("http-equiv"),
      }),
    ).toBe(`<meta content="0"><b>`);
  });

  test("an editor that changes nothing returns the document unchanged", () => {
    const html = `<img  src = "a" ><!-- <img src=b> -->`;
    expect(rewriteStartTags(html, { img: () => {} })).toBe(html);
  });
});

// The HTML tokenizer's parse errors are recoverable: a browser reads on, and
// so must the scanner (https://html.spec.whatwg.org/multipage/parsing.html#parse-errors).
// Real email HTML carries them — a Strava mail's `<… ="">` made Mail's reader 500.
describe("tokenizer parse errors are recovered from as the spec does", () => {
  function only(html: string, name = "a"): ScannedElement {
    const found = elements(html, name);
    expect(found).toHaveLength(1);
    return found[0]!;
  }

  test('unexpected-equals-sign-before-attribute-name: `=""` is an attribute named `=""`', () => {
    const el = only(`<td style="color:red" ="" width="10">x</td>`, "td");
    expect(el.attributeNames).toEqual(["style", '=""', "width"]);
    expect(el.attr("style")).toBe("color:red");
    expect(el.attr('=""')).toBe("");
    expect(el.attr("width")).toBe("10");
    expect(only(`<a ==1>`).attributeNames).toEqual(["="]);
    expect(only(`<a ==1>`).attr("=")).toBe("1");
    expect(only(`<a =x b>`).attributeNames).toEqual(["=x", "b"]);
    expect(only(`<a = b=1>`).attr("b")).toBe("1");
  });

  test("unexpected-character-in-attribute-name keeps the character in the name", () => {
    const el = only(`<a "x"=1 'y' <b=2 c=3>`);
    expect(el.attributeNames).toEqual(['"x"', "'y'", "<b", "c"]);
    expect(el.attr('"x"')).toBe("1");
    expect(el.attr("<b")).toBe("2");
    expect(el.attr("c")).toBe("3");
  });

  test("missing whitespace, duplicates, solidus, unquoted quotes, missing value", () => {
    expect(only(`<a b="1"c='2'd=3>`).attributeNames).toEqual(["b", "c", "d"]);
    expect(only(`<a b=1 B=2>`).attr("b")).toBe("1");
    expect(only(`<a/b=1/ c>`).attributeNames).toEqual(["b", "c"]);
    expect(only(`<a b=x"y'z<w>`).attr("b")).toBe(`x"y'z<w`);
    expect(only(`<a b="1""c">`).attributeNames).toEqual(["b", '"c"']);
    expect(only(`<a b= x>`).attr("b")).toBe(" x");
    expect(only(`<a b=>`).attr("b")).toBe("");
  });

  test("character reference errors decode as the browser does", () => {
    const el = only(
      `<a b="&amp &notit; &#0; &#x110000; &#xD800; &#128; &#; &bogus;">`,
    );
    expect(el.attr("b")).toBe("& ¬it; � � � € &#; &bogus;");
  });

  test("tag-level errors: end-tag attributes, eof in tag, bogus comments, stray `<`", () => {
    const html = `<p>1 < 2 <? x ?> <!x> <1> </> </p b="z"> <!--> <!-- a <!-- b --!> <![CDATA[c]]> <a b="1">t</a><a c="2`;
    expect(elements(html, "a").map((a) => a.attributeNames)).toEqual([["b"]]);
    expect(texts(html, "a")).toEqual(["t"]);
  });

  test("edits splice around a malformed attribute and leave it as written", () => {
    const html = `<img ="" src="a.png" alt=x>`;
    expect(
      rewriteStartTags(html, {
        img: (el) => {
          el.setAttribute("src", "b.png");
          el.removeAttribute("alt");
        },
      }),
    ).toBe(`<img ="" src="b.png">`);
    expect(
      edited(rewriteStartTag(html, "img", (el) => el.setAttribute("=", "v"))),
    ).toBe(`<img ="" src="a.png" alt=x =="v">`);
  });

  test("a removal stops at HTML whitespace: a no-break space belongs to the value before", () => {
    const html = `<a x=1\u00a0 y>`;
    expect(rewriteStartTags(html, { a: (el) => el.removeAttribute("y") })).toBe(
      `<a x=1\u00a0>`,
    );
    expect(
      rewriteStartTags(html, {
        a: (el) => {
          el.removeAttribute("y");
          el.setAttribute("x", "Q");
        },
      }),
    ).toBe(`<a x="Q">`);
  });

  test("never throws on arbitrary markup (seeded fuzz)", () => {
    const alphabet = [
      `<`,
      `>`,
      `/`,
      `=`,
      `"`,
      `'`,
      ` `,
      `\n`,
      `a`,
      `b`,
      `A`,
      `!`,
      `-`,
      `?`,
      `&`,
      `#`,
      `;`,
      `\0`,
      ` `,
      `x`,
      `<a `,
      `</a>`,
      `<b `,
      `<!--`,
      `-->`,
      `<title>`,
      `<script>`,
    ];
    let seed = 0x5eed;
    const next = () => {
      seed = (seed * 1103515245 + 12345) >>> 0;
      return seed;
    };
    for (let i = 0; i < 3000; i++) {
      let html = "";
      const len = next() % 40;
      for (let j = 0; j < len; j++) html += alphabet[next() % alphabet.length];
      const read = (el: ScannedElement) =>
        el.attributeNames.map((n) => el.attr(n));
      scanHtml(html, {
        elements: { a: read, b: read },
        text: { a: () => {}, title: () => {} },
      });
      const out = rewriteStartTags(html, {
        a: (el) => {
          el.setAttribute("b", "v");
          for (const n of el.attributeNames)
            if (n !== "b") el.removeAttribute(n);
        },
      });
      scanHtml(out, { elements: { a: read } });
      rewriteStartTag(html, "b", (el) => el.setAttribute("x", "1"));
    }
  });
});
