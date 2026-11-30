// The `admin:exclusions-closed` question, asked of each schema file in the
// schema question host (`askSchemaFiles`): every drizzle `PgTable` the file
// exports — exactly the set drizzle-kit migrates — with the foreign keys it
// declares, read off the BUILT table (`getTableConfig`), however they were
// spelled (a column's `.references()` or a table-level `foreignKey()`).
import { getTableName, is } from "drizzle-orm";
import { PgTable, getTableConfig } from "drizzle-orm/pg-core";
import type { SchemaQuestion } from "@plugins/database/plugins/migrations/plugins/schema-question/core";

export type FkAnswer = {
  table: string;
  foreignKeys: { constraint: string; references: string }[];
}[];

export default {
  answer(_file, exports) {
    const tables: FkAnswer = [];
    for (const value of Object.values(exports)) {
      if (!is(value, PgTable)) continue;
      tables.push({
        table: getTableName(value),
        foreignKeys: getTableConfig(value).foreignKeys.map((fk) => ({
          constraint: fk.getName(),
          references: getTableName(fk.reference().foreignTable),
        })),
      });
    }
    return tables;
  },
} satisfies SchemaQuestion<FkAnswer>;
