// A plugin's backup and fork exclusions checked against its own drizzle
// tables, without a database.
export { assertExclusionsClosed } from "./exclusions-closed";
// A database's catalog state (ready / half-dropped / absent): what the test
// pool's lease reads before handing a member out.
export { databaseState } from "../internal/databases";
