import { defineZLayer } from "@plugins/primitives/plugins/css/plugins/z-layers/plugins/stack/web";

/** The notice over a held backend's open tab — its place on the top-layer stack (z-layers/stack). */
export const BackendHeldLayer = defineZLayer({
  id: "backend-held",
  label: "The notice over a tab whose backend is held",
});
