// Which lines of a stylesheet declare padding or margin. Pure text in.

/** `/* … *​/` comments blanked (newlines kept, so line numbers hold). */
function withoutComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
}

const SPACING = /(?:^|[;{\s])((?:padding|margin)(?:-[a-z-]+)?)\s*:/;

export interface SpacingDeclaration {
  /** 1-based line. */
  line: number;
  /** The property declared (`padding-inline`, `margin-top`). */
  property: string;
}

/** Every padding / margin declaration of `css`, in order. */
export function spacingDeclarations(css: string): SpacingDeclaration[] {
  const out: SpacingDeclaration[] = [];
  withoutComments(css)
    .split("\n")
    .forEach((text, i) => {
      const m = SPACING.exec(text);
      if (m !== null) out.push({ line: i + 1, property: m[1]! });
    });
  return out;
}
