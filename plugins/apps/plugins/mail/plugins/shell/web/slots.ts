import type { AppShellSidebarItem } from "@plugins/primitives/plugins/app-shell/web";
import {
  defineRenderSlot,
  defineWrapperSlot,
} from "@plugins/primitives/plugins/slot-render/web";

export const MailShell = {
  /**
   * Mail's app sidebar (the shell's, beside the columns): the views and
   * labels (`mail/threads`), and whatever else a plugin adds there.
   */
  Sidebar: defineRenderSlot<AppShellSidebarItem>({
    docLabel: (p) => p.title,
  }),
  /**
   * App-scoped wrappers folded around the whole Mail surface — sidebar and
   * columns alike: state both read, such as the Mail surface's views
   * (`mail/threads`' `MailViewsScope`). Contributions nest outside-in in
   * contribution order; the slot paints nothing itself.
   */
  Provider: defineWrapperSlot(),
};
