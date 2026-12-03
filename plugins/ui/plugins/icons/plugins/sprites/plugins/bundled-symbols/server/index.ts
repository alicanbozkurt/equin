import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { defineWarmup } from "@plugins/infra/plugins/warmup/server";
import { ALL_STYLE_KEYS } from "@plugins/ui/plugins/icons/core";
import {
  codeSymbolNames,
  RuntimeSymbolDrawer,
  savedIconNames,
} from "@plugins/ui/plugins/icons/plugins/sprites/server";
import { bundledSymbolsDrawer, drawAndKeep } from "./internal/drawer";

export default {
  description:
    "The saved-icon drawings of a host without the computer's icon sets (the browser composition): provides the RuntimeSymbolDrawer from the Material Symbols set bundled with the worker (weight 400, every shape and fill; a light style draws its 400 drawing), loaded lazily and only on a miss. Its warm-ups draw every saved name in every style, and every code symbol (the build's icon manifest) in every style too — a theme's style (Pages' rounded) draws the chrome from the snapshot, never from an 8 MB set fetched at the visit — and keep those drawings in the host's storage (a picker's are held in memory only), so a build-time snapshot ships the demo's icons and chrome drawn and a visitor never loads the set for them. Never booted by the desktop.",
  contributions: [RuntimeSymbolDrawer.provide(bundledSymbolsDrawer)],
  register: [
    defineWarmup({
      name: "icons.bundled-symbols.draw-saved",
      description:
        "Draw every saved icon name in every style into the host's storage (the snapshot carries them)",
      scope: "worktree",
      run: async () => {
        const names = await savedIconNames();
        for (const key of ALL_STYLE_KEYS) {
          await drawAndKeep(key, names);
        }
      },
    }),
    defineWarmup({
      name: "icons.bundled-symbols.draw-code",
      description:
        "Draw every code symbol in every style into the host's storage (the snapshot carries them): a scope's chrome draws from its own host, never the page's server, and in whatever style its theme picks without loading the set",
      scope: "worktree",
      // Every style, not the default one only: a visitor's first frame in a
      // theme with another style (Pages' and the hints' `rounded`) otherwise
      // asked its chrome glyphs of the set — a 960 KB (brotli) chunk and an
      // 8 MB module parsed in the worker — and on a slow link the read stayed
      // unanswered past the live-state watchdog's 15 s (report-1795034221-qlgg1j).
      // Measured 2026-12-03: 411 names in 12 styles are 80 KB brotli of the
      // snapshot (2 styles: 37 KB).
      run: async () => {
        const names = codeSymbolNames();
        for (const key of ALL_STYLE_KEYS) {
          await drawAndKeep(key, names);
        }
      },
    }),
  ],
} satisfies ServerPluginDefinition;
