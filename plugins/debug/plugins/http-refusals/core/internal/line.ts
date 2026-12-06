import { z } from "zod";

/** Who sent a refused request, as far as the backend can tell. */
export const RefusalCallerSchema = z.object({
  /** The gateway's principal stamp, read fail-closed (`principal/core`). */
  principal: z.string(),
  /** For an owner: a browser page, a tool (CLI, MCP, script, agent shell), or unknown. */
  via: z.string().optional(),
});
export type RefusalCaller = z.infer<typeof RefusalCallerSchema>;

/** What one `http-refusals` line holds (its `line`, JSON). */
export const RefusalLineSchema = z.object({
  route: z.string().nullable(),
  method: z.string(),
  path: z.string(),
  status: z.number().int(),
  /** The body's first characters; `null` for an empty body. */
  message: z.string().nullable(),
  /** Why the body could not be read, when it could not. */
  bodyError: z.string().optional(),
  /** Who asked. Absent on lines written before 2026-12-06. */
  caller: RefusalCallerSchema.optional(),
});
export type RefusalLine = z.infer<typeof RefusalLineSchema>;
