import { defineDataView } from "@plugins/primitives/plugins/data-view/web";

/**
 * The Mail surface: one view list over Mail's sources, its views held above
 * the app (`MailViewsScope`) so the app sidebar and the threads list read
 * the same ones. Marker scraped by codegen (data-views.generated.ts); must
 * live in web/**.
 */
export const THREADS_VIEW = defineDataView("mail.threads");
