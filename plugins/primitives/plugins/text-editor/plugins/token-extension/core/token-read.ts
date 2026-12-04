import type { ReactNode } from "react";
import type { TokenFields } from "./inline-token-types";

/**
 * How a token family READS outside an editor — the half every read-only
 * surface (`<Markdown>`, a sent message, a description at rest) draws it with.
 *
 * Required of every family a `TextEditor` knows (see `token-extension/web`'s
 * `registerTokenFamily`): a family that draws in the editor and nowhere else is
 * what let the editor and the read surfaces drift apart, so a family that does
 * not say how it reads does not compile.
 *
 * - `"token"` — the token is one thing on screen, drawn by `render` from its
 *   fields (`null`: not mine after all — the raw text is shown). `layout`
 *   says where it sits: `"inline"` in the line, `"block"` on lines of its own
 *   (a read surface lifts it out of its paragraph).
 * - `"markup"` — the token is a delimiter of a structure the surrounding text
 *   draws (a `<go>` marker, a `- [x] ` pick): there is nothing to draw for it
 *   alone, and `reason` names what draws it.
 *
 * Type only: this module is in the synchronously loadable half and must not
 * import React as a value.
 */
export type TokenRead<F extends TokenFields = TokenFields> =
  | {
      readonly kind: "token";
      readonly layout: "inline" | "block";
      render(fields: F, token: string): ReactNode | null;
    }
  | { readonly kind: "markup"; readonly reason: string };
