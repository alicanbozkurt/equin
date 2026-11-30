import { pgTable, text } from "drizzle-orm/pg-core";

/**
 * The install's random salt for every visitor `ip_hash`, created on first
 * use. One row: a fixed `name`, so concurrent first submissions converge on
 * one salt. Declared `NeverMirrored` (`mirror.ts`): with it, a hash is
 * reproducible from an IP, so it never leaves the box.
 */
export const visitorGuardSalt = pgTable("visitor_guard_salt", {
  name: text("name").primaryKey(),
  /** 32 random bytes, hex. */
  salt: text("salt").notNull(),
});
