import {
  defineDataViewSources,
  defineItemActions,
} from "@plugins/primitives/plugins/data-view/web";
import type { MailThreadRow } from "@plugins/apps/plugins/mail/plugins/cache/core";
import type { ThreadId } from "@plugins/apps/plugins/mail/plugins/provider/core";
import type { MailboxesState } from "./internal/mailboxes";
import type { FieldOptionsResult } from "@plugins/primitives/plugins/data-view/core";
import type { Activation } from "@plugins/primitives/plugins/link-gesture/core";

/** The thread list's row actions (the hover cluster): triage. */
export const ThreadItemActions = defineItemActions<MailThreadRow>();

/** What the Mail surface hands each of its sources. */
export interface MailHostProps {
  /** The account's mailboxes (labels, roles, counts), as the sidebar reads them. */
  mailboxes: MailboxesState;
  /** The labels as the `mailboxes` field's options (a tag forest). */
  labelOptions: FieldOptionsResult;
  /** The active view's id (a built-in's, a label's, one of the user's). */
  activeViewId: string;
  /** The thread open in the reader beside the list, if any. */
  openThreadId: ThreadId | undefined;
  /** A thread opened in the reader beside the list: a link (⌘-click: a tab). */
  threadLink: (threadId: string) => Activation;
  /** Mail sorting is on: the Inbox folds into bundles. */
  sorting: boolean;
  /** Switch the surface to another of its views (a bundle row's "Open as a view"). */
  openView: (viewId: string) => void;
}

/**
 * The Mail surface's sources — one view list in the sidebar over them: the
 * threads (`threads`: every view naming no source, the built-ins, the
 * labels, the user's own) and any other list of the same mail (Upcoming).
 */
export const MailSources = defineDataViewSources<MailHostProps>();
