/**
 * The colours a status tone owns (`primitives/css/status-dot`'s `StatusTone`):
 * info is `live`, warning `attention`, success `success`, destructive `failed`.
 * A class naming one of them is a status colour, and a status is painted by its
 * tone — never by a raw class — so one colour keeps one meaning app-wide.
 */
export type StatusColorName = "info" | "warning" | "success" | "destructive";

/**
 * A literal class string that names no status colour. A string that is not
 * fully known is refused too — `string`, or a template with a `${string}` hole
 * (`bg-${x}`): what it holds cannot be checked, so a colour map feeding a raw
 * paint is declared with literal values (`as const`, or a literal-union return
 * type). The hole test: `Record` over a pattern or `string` is an index
 * signature, which `{}` satisfies; over literals its keys are required.
 */
export type NonStatusClass<S extends string> =
  {} extends Record<S, true>
    ? never
    : S extends `${string}${StatusColorName}${string}`
      ? never
      : S;

declare const paintClassBrand: unique symbol;

/**
 * A raw colour class for a chip or dot whose colour is NOT a status: a tag's
 * colour, a categorical series, the primary accent. `Badge`'s and
 * `StatusDot`'s raw arms take only this, and the one way to make it is
 * {@link paintClass}, which rejects a status colour at compile time.
 *
 * No flaw: a categorical or accent colour has no tone to name it, so the raw
 * arm has to stay; the brand is what keeps a status colour out of it.
 */
export type PaintClass = string & { readonly [paintClassBrand]: true };

/**
 * Mint a {@link PaintClass}. (A cast — `as PaintClass` — skips the check; don't.) `paintClass("bg-categorical-3/15 text-categorical-3")`
 * compiles; `paintClass("bg-success")` does not — paint a status by its tone
 * (`<StatusDot tone="success" />`, `<Badge variant="success">`).
 */
export function paintClass<const S extends string>(
  cls: S & NonStatusClass<S>,
): PaintClass {
  return cls as string as PaintClass;
}
