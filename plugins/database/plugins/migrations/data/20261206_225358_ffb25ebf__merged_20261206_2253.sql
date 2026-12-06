-- singularity:snapshot id=a8db57f3-b9ed-4feb-87b5-5284c6bf665d parents=f038cdda-04b0-45ec-9fa2-4814e706a172
-- singularity:supersedes 3b8bfd81
-- singularity:supersedes 3b8bfd81 <- c554b181
-- singularity:phase expand
CREATE TABLE "table_mirror_staged" (
	"replica_id" text NOT NULL,
	"tbl" text NOT NULL,
	"pk" jsonb NOT NULL,
	"deleted" boolean NOT NULL,
	"h" text,
	"row" text,
	CONSTRAINT "table_mirror_staged_replica_id_tbl_pk_pk" PRIMARY KEY("replica_id","tbl","pk")
);
ALTER TABLE "table_mirror_replicas" ADD COLUMN "pending_xids" jsonb;
-- singularity:phase contract
ALTER TABLE "table_mirror_staged" ADD CONSTRAINT "table_mirror_staged_replica_id_table_mirror_replicas_id_fk" FOREIGN KEY ("replica_id") REFERENCES "public"."table_mirror_replicas"("id") ON DELETE cascade ON UPDATE no action;
-- singularity:claims
