// Which `@utility` blocks of a stylesheet pad on the inline axis, and which of
// those lack the surface parts' step-out reset. Pure text in, names out.

const RESETS = ["--part-out-fill: 0px", "--part-out-edge: 0px"] as const;

/** `/* … *​/` comments removed, so prose about padding is not a declaration. */
function withoutComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** One rule block: its own declarations, nested blocks left out. */
interface Block {
  declarations: string;
}

/** Every `@utility <name> { … }`, as its own block followed by each nested one. */
function utilities(css: string): { name: string; blocks: Block[] }[] {
  const out: { name: string; blocks: Block[] }[] = [];
  const head = /@utility\s+([\w.-]+)\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = head.exec(css)) !== null) {
    const blocks: Block[] = [];
    // A stack of open blocks; text between braces belongs to the innermost.
    const open: Block[] = [{ declarations: "" }];
    let i = head.lastIndex;
    for (; i < css.length && open.length > 0; i++) {
      const ch = css[i]!;
      if (ch === "{") {
        // The selector text read so far is not a declaration of the parent.
        const parent = open[open.length - 1]!;
        const cut = parent.declarations.lastIndexOf(";") + 1;
        parent.declarations = parent.declarations.slice(0, cut);
        open.push({ declarations: "" });
      } else if (ch === "}") {
        blocks.push(open.pop()!);
      } else {
        open[open.length - 1]!.declarations += ch;
      }
    }
    out.push({ name: m[1]!, blocks });
    head.lastIndex = i;
  }
  return out;
}

/** The value of each inline padding declaration of a block. */
function inlinePaddings(block: Block): string[] {
  const out: string[] = [];
  for (const decl of block.declarations.split(";")) {
    const m =
      /^\s*padding(-inline(?:-start|-end)?|-left|-right)?\s*:\s*(.+?)\s*$/s.exec(
        decl,
      );
    if (m !== null) out.push(m[2]!);
  }
  return out;
}

/** A padding value that insets nothing on the inline axis (`0`, `0px 0`, …). */
function isZero(value: string): boolean {
  return value.split(/\s+/).every((part) => /^0(px|rem|em)?$/.test(part));
}

/** Whether a block moves its content in on the inline axis. */
function padsInline(block: Block): boolean {
  return inlinePaddings(block).some((value) => !isZero(value));
}

/**
 * The `@utility` names holding a block that pads on the inline axis without
 * declaring both step-out resets IN THAT SAME BLOCK: a padding in
 * `&[data-inline] { … }` is reset there, where it applies.
 */
export function paddersWithoutReset(css: string): string[] {
  return utilities(withoutComments(css))
    .filter(({ blocks }) =>
      blocks.some(
        (block) =>
          padsInline(block) &&
          !RESETS.every((r) => block.declarations.includes(r)),
      ),
    )
    .map(({ name }) => name);
}

/** How many `@utility` blocks pad on the inline axis at all. */
export function padderCount(css: string): number {
  return utilities(withoutComments(css)).filter(({ blocks }) =>
    blocks.some(padsInline),
  ).length;
}
