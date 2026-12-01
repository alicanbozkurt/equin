import { z } from "zod";
import { defineConfig } from "@plugins/config_v2/core";
import { boolField } from "@plugins/fields/plugins/bool/plugins/config/core";
import { jsonField } from "@plugins/fields/plugins/json/plugins/config/core";

/**
 * Mail v2 sorting's switch (Settings → Config → mail-sorting). Off until
 * the Inbox's new shape lands (design task 6): while off, nothing is sorted
 * and the thread fields (Bundle, Needs you, Sorting) stay empty, so Mail is
 * unchanged.
 */
export const mailSortingConfig = defineConfig({
  name: "mail-sorting",
  fields: {
    enabled: boolField({
      default: false,
      label: "Sort mail into bundles",
      description:
        "Sort each received message once into a bundle (Code, Going out, Reading, …) or as needing you, from your labels, your rules and known senders. Off until the Inbox's bundles are ready.",
    }),
  },
});

/**
 * Which Gmail labels act as bundles (design §1, "Labels as bundles"): all
 * by default; a label's own switch wins, a sub-label follows its nearest
 * ancestor with one. Written by the bundle and label menus (later steps).
 */
export const mailBundlesConfig = defineConfig({
  name: "mail-bundles",
  fields: {
    labelsAreBundles: boolField({
      default: true,
      label: "Labels are bundles",
      description:
        "Mail under one of your labels is folded into that label's bundle instead of a built-in one. Mail that needs you keeps its own row.",
    }),
    labels: jsonField({
      default: {},
      label: "Per label",
      description:
        "Labels switched on or off as bundles, by label id (a sub-label follows its nearest parent with a switch).",
      schema: z.record(z.string(), z.boolean()),
    }),
  },
});
