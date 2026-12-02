import {
  defineListStepper,
  type ListStep,
} from "@plugins/primitives/plugins/data-view/plugins/list/web";

/**
 * The threads list's step (j / k), shared with the open thread's pane: Done
 * and Delete there open the next thread of the list, as `j` would.
 */
export const mailThreadsStepper = defineListStepper("mail.threads");

/**
 * Moves the reader off the open thread, which an action is about to take out
 * of the list: on to the next thread of the list (the one below, else the one
 * above, as j / k step — inside an open bundle, its next thread), or `close`
 * when there is none. Run BEFORE the op is drawn, so the step reads the rows
 * the list drew with the thread still in them. A step that only grows the
 * list (`loading`: the next thread is not read yet) closes.
 */
export function stepOffOpenThread(
  stepper: ListStep | null,
  close: () => void,
): void {
  if (stepper !== null) {
    const down = stepper.step(1);
    if (down === "stepped") return;
    if (down === "end" && stepper.step(-1) === "stepped") return;
  }
  close();
}
