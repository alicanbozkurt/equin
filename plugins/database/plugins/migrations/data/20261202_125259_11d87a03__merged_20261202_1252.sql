-- singularity:snapshot id=2fe49360-3cb3-4453-ba8f-c5ea46afebea parents=084a549a-a2ac-45c7-a73b-a78233d3492a
-- singularity:supersedes 0038ddd7
-- singularity:supersedes 0038ddd7 <- d2ab270e
-- singularity:phase expand
CREATE INDEX "page_blocks_page_type_live_idx" ON "page_blocks" USING btree ("page_id","type") WHERE deleted_at IS NULL;
-- singularity:phase contract
-- singularity:claims
