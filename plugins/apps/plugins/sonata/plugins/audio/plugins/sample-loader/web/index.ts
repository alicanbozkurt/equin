import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";

export { notesToLoad, sharedSampleLoader } from "./shared-loader";
export type { SampleSource } from "./shared-loader";

export default {
  description:
    "Sonata audio sample loader: the SampleLoader every smplr instrument built against an AudioContext is given, over one refcounted cache of decoded samples per context and source — shared per sample by every instrument holding it, so N copies of an instrument cost one download and one decode, and dropped once no live instrument holds it (each holds through a lifetime signal aborted on dispose), so a tab keeps only what its current tracks play. notesToLoad: a voice range as smplr's notesToLoad.",
  contributions: [],
} satisfies PluginDefinition;
