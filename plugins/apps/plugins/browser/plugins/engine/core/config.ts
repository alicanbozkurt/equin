import { defineConfig } from "@plugins/config_v2/core";
import { boolField } from "@plugins/fields/plugins/bool/plugins/config/core";

/**
 * The browser engine's settings. `keepRunning` is read by main's backend
 * (`machine/internal/resident.ts`), which holds a lease on the engine host
 * while it is on.
 */
export const browserEngineConfig = defineConfig({
  fields: {
    keepRunning: boolField({
      default: false,
      label: "Keep the browser engine running",
      description:
        "When on, the Chromium the Browser app and web-page panes draw from is started with main and kept running, so a page opens without waiting for Chromium to start. It costs about half a gigabyte of memory while no page is open. Off by default: Chromium starts on the first page and stops 30 minutes after the last one closes.",
    }),
  },
});
