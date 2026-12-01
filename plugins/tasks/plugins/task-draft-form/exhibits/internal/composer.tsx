import {
  defineKept,
  useKept,
} from "@plugins/primitives/plugins/kept-state/web";
import { useState } from "react";
import { z } from "zod";
import type { LaunchOptionValues } from "@plugins/tasks/plugins/launch-options/web";
import { TaskDraftComposer } from "../../web/components/task-draft-composer";

/** The exhibit's text: view state of the exhibit, kept like any composer's. */
const composerExhibitText = defineKept({
  owner: "task-draft.composer-exhibit",
  tier: "view",
  schema: z.string(),
});

/**
 * The Improve popover's composer, exhibited on its own (the `task-draft/composer` exhibit): the real
 * field, prose actions and launch-option pills, seeded from the
 * same defaults the popover uses. An exhibit, not a working copy — typing and
 * toggling work, submitting does nothing.
 */
export default function ComposerExhibit() {
  const text = useKept(composerExhibitText, "");
  const [launchOptions, setLaunchOptions] = useState<LaunchOptionValues>({});
  return (
    <TaskDraftComposer
      cardId="exhibit"
      keep={text}
      launchOptions={launchOptions}
      autoFocus={false}
      disabled={false}
      onLaunchOptionsChange={setLaunchOptions}
      onSubmitChord={() => {}}
      isHead
      relate={null}
    />
  );
}
