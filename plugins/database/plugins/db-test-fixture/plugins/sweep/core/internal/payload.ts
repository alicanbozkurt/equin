import { z } from "zod";

/** Facts read off the database's name, before the drop destroys it. */
const mint = {
  /** The database that was dropped. */
  name: z.string(),
  /** The suite label it was minted with, e.g. `page_forest_test`. */
  prefix: z.string(),
  /** The pid of the test process that minted it and then died. */
  pid: z.number(),
  /** Epoch ms at mint, decoded from the name. */
  mintedAt: z.number(),
  /** How long it sat on the cluster before the sweep found it. */
  ageMs: z.number(),
};

/**
 * What the sweep found when it reclaimed a leaked test database — one of two
 * things:
 *
 * - `leaked`: the run died before its `afterAll` dropped it; `bytes` reclaimed,
 *   measured immediately before the drop. (Rows filed before the state existed
 *   carry no `state` and read as `leaked`.)
 * - `half-dropped`: the run died DURING its drop, after Postgres had marked the
 *   database invalid (`datconnlimit = -2`). `filesLeft` is what was still on
 *   disk: `none` when the interrupted drop had already removed the directory.
 *
 * The point of carrying `prefix` and `pid` rather than just the name: the name
 * is gone the moment the database is dropped, so the report is the only place
 * the facts survive. `prefix` names the SUITE whose runs are dying, which is the
 * thing anyone acts on.
 */
export const LeakedTestDbPayloadSchema = z.union([
  z.object({
    ...mint,
    state: z.literal("leaked").default("leaked"),
    bytes: z.number(),
  }),
  z.object({
    ...mint,
    state: z.literal("half-dropped"),
    filesLeft: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("measured"), bytes: z.number() }),
      z.object({ kind: z.literal("none") }),
    ]),
  }),
]);

export type LeakedTestDbPayload = z.infer<typeof LeakedTestDbPayloadSchema>;
