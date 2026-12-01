import { z } from "zod";

// What every per-prototype read answers. A prototype is named by a URL, a
// pasted link or an agent's message — an id the reader cannot vouch for — so
// "there is no such prototype" is an answer the read gives, not a failure it
// throws: the page draws "not found" from it, the same way for every read.

/** One per-prototype read's answer: the value, or no such prototype. */
export type PrototypeAnswer<T> =
  { kind: "found"; value: T } | { kind: "no-such-prototype" };

/** The answer when the name is not a prototype (not a minted id, or no folder). */
export const NO_SUCH_PROTOTYPE = { kind: "no-such-prototype" } as const;

/** `value` as found. */
export function foundPrototype<T>(value: T): PrototypeAnswer<T> {
  return { kind: "found", value };
}

/** The wire schema of a {@link PrototypeAnswer} over `value`. */
export function prototypeAnswerSchema<S extends z.ZodType>(value: S) {
  return z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("found"), value }),
    z.object({ kind: z.literal("no-such-prototype") }),
  ]);
}
