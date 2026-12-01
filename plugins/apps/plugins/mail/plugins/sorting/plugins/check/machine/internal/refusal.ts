import { HttpError } from "@plugins/infra/plugins/endpoints/server";
import { sortingEnabled } from "@plugins/apps/plugins/mail/plugins/sorting/server";
import { SortCheckRefusal } from "../../server";

/** A draw refused (one is there, no account, sorting off) answers 409 with its reason. */
export async function refusedAs409<T>(work: () => Promise<T>): Promise<T> {
  if (!sortingEnabled())
    throw new HttpError(
      409,
      "Sorting is off: switch it on (Settings → Config → mail-sorting) to draw a sample.",
    );
  try {
    return await work();
  } catch (err) {
    if (err instanceof SortCheckRefusal) throw new HttpError(409, err.message);
    throw err;
  }
}
