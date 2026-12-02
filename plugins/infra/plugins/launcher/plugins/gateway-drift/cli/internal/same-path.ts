import { exists, realpath } from "@plugins/packages/plugins/timed-fs/core";

/** Whether two paths name one place (a slot reached through a link included). */
export async function samePath(a: string, b: string): Promise<boolean> {
  if (a === b) return true;
  if (!(await exists(a)) || !(await exists(b))) return false;
  return (await realpath(a)) === (await realpath(b));
}
