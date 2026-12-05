import { describe, expect, test } from "bun:test";
import { FreezeCopies, FreezeCopiesError } from "./freeze-copies";

/** Run `input` through the rewriter in chunks of `size` bytes. */
function rewrite(input: string, size: number): { out: string; copies: number } {
  const f = new FreezeCopies();
  const bytes = Buffer.from(input);
  const parts: Buffer[] = [];
  for (let i = 0; i < bytes.length; i += size) {
    parts.push(...f.push(bytes.subarray(i, i + size)));
  }
  parts.push(...f.end());
  return { out: Buffer.concat(parts).toString(), copies: f.copies };
}

const SCRIPT = [
  "SET client_encoding = 'UTF8';",
  'ALTER TABLE public."camelCase" OWNER TO someone;',
  'COPY public."camelCase" (id, body) FROM stdin;',
  // Rows that look like statements or block ends, escaped as pg_dump writes them.
  "a\tCOPY public.x (y) FROM stdin;",
  "COPY public.x (y) FROM stdin;\tdata",
  "b\t\\\\.",
  "c\tcafé\\r\\n",
  "\\.",
  "CREATE FUNCTION f() RETURNS int AS $$ select 1 $$ LANGUAGE sql;\r",
  "COPY public.t FROM stdin;",
  "\\.",
  "COPY public.empty (a) FROM stdin;",
  "\\.",
  "",
].join("\n");

describe("FreezeCopies", () => {
  test("each COPY loads frozen, every other byte is unchanged, whatever the chunking", () => {
    const expected = SCRIPT.replace(
      'COPY public."camelCase" (id, body) FROM stdin;\n',
      'COPY public."camelCase" (id, body) FROM stdin WITH (FREEZE);\n',
    )
      .replace(
        "COPY public.t FROM stdin;\n",
        "COPY public.t FROM stdin WITH (FREEZE);\n",
      )
      .replace(
        "COPY public.empty (a) FROM stdin;\n",
        "COPY public.empty (a) FROM stdin WITH (FREEZE);\n",
      );
    for (const size of [1, 2, 3, 7, 64, 1 << 20]) {
      expect(rewrite(SCRIPT, size)).toEqual({ out: expected, copies: 3 });
    }
  });

  test("a huge row streams through without being carried, and its escaped `\\\\.` tail is not an end", () => {
    // Rows end in `\\.` (an escaped backslash, then a dot): their last two
    // bytes are `\.`, which must not read as the end line.
    const row = `${"x".repeat(5000)}\\\\.`;
    const script = `COPY public.big (a) FROM stdin;\n${row}\n${row}\n\\.\nSELECT 1;\n`;
    const expected = script.replace(
      "FROM stdin;\n",
      "FROM stdin WITH (FREEZE);\n",
    );
    for (const size of [1, 2, 3, 64, 4096]) {
      expect(rewrite(script, size)).toEqual({ out: expected, copies: 1 });
    }
    // The carry stays small: one 1 MB row fed in 64 KB chunks holds back at
    // most a couple of bytes between chunks.
    const f = new FreezeCopies();
    f.push(Buffer.from("COPY public.big (a) FROM stdin;\n"));
    const chunk = Buffer.alloc(64 * 1024, "y");
    let passed = 0;
    for (let i = 0; i < 16; i++) {
      passed += Buffer.concat(f.push(chunk)).length;
    }
    expect(passed).toBe(16 * chunk.length);
  });

  test("a row's `\\.` tail arriving alone after a passed-through chunk is not read as the end line", () => {
    // Cut so that the second backslash and the dot of a row's escaped `\\.`
    // arrive as their own chunk, mid-row, right after a chunk passed through.
    // Were they read as a line start, the block would end there and the next
    // row (which looks like a COPY statement) would be rewritten.
    const head = `COPY public.big (a) FROM stdin;\n${"x".repeat(100)}\\`;
    const script = `${head}\\.\nCOPY public.y (b) FROM stdin;\n\\.\n`;
    const f = new FreezeCopies();
    const parts = [
      ...f.push(Buffer.from(head)),
      ...f.push(Buffer.from("\\.")),
      ...f.push(Buffer.from(script.slice(head.length + 2))),
      ...f.end(),
    ];
    expect(Buffer.concat(parts).toString()).toBe(
      script.replace("FROM stdin;\n", "FROM stdin WITH (FREEZE);\n"),
    );
    expect(f.copies).toBe(1);
  });

  test("a script cut inside a data block is refused", () => {
    expect(() => rewrite("COPY public.t (a) FROM stdin;\n1\n", 5)).toThrow(
      FreezeCopiesError,
    );
  });

  test("a COPY statement of another shape is refused rather than loaded unfrozen", () => {
    expect(() => rewrite("COPY public.t (a) FROM '/x';\n", 4)).toThrow(
      FreezeCopiesError,
    );
  });

  test("an unterminated last line passes through", () => {
    expect(rewrite("SELECT 1;\nSELECT 2;", 3).out).toBe("SELECT 1;\nSELECT 2;");
  });
});
