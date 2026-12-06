import { defineObservationSink } from "@plugins/primitives/plugins/report-sink/core";
import type { RefusalLine } from "../../core";

/** One refusal as `recordRefusal` wrote it, and when it was answered. */
export interface RefusalObservation {
  line: RefusalLine;
  t: number;
}

/**
 * Every refusal this backend records, to whoever watches (the unusual-refusals
 * watch, `plugins/unusual`). An observation sink: nothing is held while no
 * one subscribes — a composition without the watch just logs.
 */
export const refusalObservations = defineObservationSink<RefusalObservation>();
