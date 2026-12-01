import { z } from "zod";
import { CpuSaturationSchema } from "@plugins/debug/plugins/sentinel/plugins/status-file/core";

/** The report kind filed when the CPU saturation backstop raises. */
export const CPU_SATURATION_KIND = "cpu-saturation";

/** The `cpu-saturation` report's payload: the finding as raised. */
export const CpuSaturationReportPayloadSchema = z.object({
  saturation: CpuSaturationSchema,
  /** Normal-priority CPU over the window, in cores. */
  foregroundCores: z.number(),
  cores: z.number().int().positive(),
  windowMs: z.number(),
});
export type CpuSaturationReportPayload = z.infer<
  typeof CpuSaturationReportPayloadSchema
>;
