import { describe, expect, it } from "bun:test";
import type { DataViewRowEntry } from "@plugins/primitives/plugins/data-view/core";
import type { MailThreadRow } from "@plugins/apps/plugins/mail/plugins/cache/core";
import { roleMailboxId } from "@plugins/apps/plugins/mail/plugins/provider/core";
import { doneAllTarget, drawnThreads } from "./done-all";

const inbox = roleMailboxId("inbox");

function thread(
  id: string,
  over: Partial<Pick<MailThreadRow, "mailboxes" | "pinned">> = {},
): MailThreadRow {
  return {
    id,
    mailboxes: [inbox],
    pinned: false,
    ...over,
  } as unknown as MailThreadRow;
}

const row = (t: MailThreadRow): DataViewRowEntry<unknown> => ({
  row: t,
  key: t.id,
});

/** A bundle (fold) row over its loaded members, as data-view's fold-by builds it. */
function bundle(members: MailThreadRow[]): DataViewRowEntry<unknown> {
  return {
    row: members[0],
    key: "fold:bundle:code",
    children: members.map(row),
    foldGroup: {
      fieldId: "bundle",
      valueKey: "code",
      label: "Code",
      count: { kind: "atLeast", n: members.length },
      rows: members,
    },
  };
}

describe("Done all marks only the mail drawn", () => {
  it("a bundle's: exactly the members its row counts", () => {
    const members = [thread("b1"), thread("b2"), thread("b3")];
    const group = bundle(members).foldGroup!;
    const target = doneAllTarget(group.rows as MailThreadRow[]);
    expect(target).toEqual({ ids: ["b1", "b2", "b3"], pinnedKept: 0 });
    expect(target!.ids.length).toBe(group.count.n);
  });

  it("a day's: its rows, attached rows and the bundle rows in it, nothing else", () => {
    const entries: DataViewRowEntry<unknown>[] = [
      row(thread("t1")),
      { ...row(thread("t2")), children: [row(thread("t2a"))] },
      bundle([thread("b1"), thread("b2")]),
    ];
    expect(drawnThreads(entries).map((t) => t.id)).toEqual([
      "t1",
      "t2",
      "t2a",
      "b1",
      "b2",
    ]);
    expect(doneAllTarget(drawnThreads(entries))?.ids).toEqual([
      "t1",
      "t2",
      "t2a",
      "b1",
      "b2",
    ]);
  });

  it("leaves pinned threads and threads already out of the Inbox, counting the pinned", () => {
    const target = doneAllTarget([
      thread("a"),
      thread("p", { pinned: true }),
      thread("done", { mailboxes: [] }),
    ]);
    expect(target).toEqual({ ids: ["a"], pinnedKept: 1 });
  });

  it("offers nothing when nothing drawn is in the Inbox and unpinned", () => {
    expect(doneAllTarget([])).toBeNull();
    expect(doneAllTarget([thread("p", { pinned: true })])).toBeNull();
  });
});
