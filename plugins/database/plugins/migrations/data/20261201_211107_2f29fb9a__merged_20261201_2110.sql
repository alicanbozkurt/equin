-- singularity:snapshot id=2c3adc18-372b-4df7-bbde-17a402ecc95b parents=f0b0ac4f-616b-44cb-8d3f-45e0cc4c2410
-- singularity:supersedes f89c8f81
-- singularity:supersedes f89c8f81 <- cca7c2fe
-- singularity:phase expand
ALTER TABLE "site_feed_syndications" ADD COLUMN "url" text;
-- singularity:phase contract
-- singularity:claims
