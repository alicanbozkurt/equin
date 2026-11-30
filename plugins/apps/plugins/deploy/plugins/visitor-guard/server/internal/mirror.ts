import { NeverMirrored } from "@plugins/database/plugins/table-mirror/plugins/source/server";
import { visitorGuardSalt } from "./tables";

export const visitorGuardSaltNeverMirrored = NeverMirrored({
  tables: [visitorGuardSalt],
  reason:
    "the install's salt is what makes a visitor's ip_hash reproducible from their IP; it never leaves the box",
});
