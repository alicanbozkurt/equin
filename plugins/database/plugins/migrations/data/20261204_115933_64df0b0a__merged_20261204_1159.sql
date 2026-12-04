-- singularity:snapshot id=cbbfb4ed-ace9-4909-a435-bbef708ea75b parents=dfc78f27-d0ca-4be6-84eb-6143a4f57455
-- singularity:supersedes 06707035
-- singularity:phase expand
CREATE TABLE "place_search_history" (
	"id" text PRIMARY KEY NOT NULL,
	"google_place_id" text NOT NULL,
	"query" text NOT NULL,
	"candidate" jsonb NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX "place_search_history_opened_at_idx" ON "place_search_history" USING btree ("opened_at");
-- singularity:phase contract
CREATE UNIQUE INDEX "place_search_history_google_place_id_idx" ON "place_search_history" USING btree ("google_place_id");
-- singularity:claims
