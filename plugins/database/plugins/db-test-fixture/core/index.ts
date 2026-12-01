export {
  parseTestDbName,
  TEST_DB_SUFFIX,
  TEST_DB_TTL_MS,
} from "./internal/scratch-name";
export type { TestDbName } from "./internal/scratch-name";
export {
  parseTestPoolDbName,
  parseTestPoolRecord,
  testPoolDbName,
  testPoolRecordSchema,
  TEST_POOL_IDLE_TTL_MS,
  TEST_POOL_LEASE_CLASS,
  TEST_POOL_SUFFIX,
} from "./internal/pool-name";
export type { TestPoolRecord } from "./internal/pool-name";
