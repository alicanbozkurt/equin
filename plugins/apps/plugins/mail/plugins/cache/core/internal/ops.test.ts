import { describe, expect, test } from "bun:test";
import {
  applyMailOp,
  primaryMailAction,
  undoMailOp,
  type MailThreadOp,
} from "./ops";

const INBOX = "role:inbox";
const TRASH = "role:trash";

describe("mail ops", () => {
  test("a locked thread's Done leaves it as it was; every other op still acts on it", () => {
    const t = { mailboxes: [INBOX], unread: true, locked: true };
    expect(applyMailOp(t, { kind: "archive" })).toEqual(t);
    expect(applyMailOp(t, { kind: "trash" }).mailboxes).toEqual([TRASH]);
    expect(
      applyMailOp({ ...t, locked: null }, { kind: "archive" }).mailboxes,
    ).toEqual([]);
  });

  test("each op sets a state: applying it twice is applying it once", () => {
    const t = { mailboxes: [INBOX, "L1"], unread: true };
    const ops: MailThreadOp[] = [
      { kind: "archive" },
      { kind: "trash" },
      { kind: "move-to-inbox" },
      { kind: "spam" },
      { kind: "not-spam" },
      { kind: "read", unread: false },
      { kind: "labels", add: ["L2"], remove: ["L1"] },
    ];
    for (const op of ops) {
      const once = applyMailOp(t, op);
      expect(applyMailOp(once, op)).toEqual(once);
    }
  });

  test("trash leaves the inbox; move to inbox brings it back out of trash", () => {
    const trashed = applyMailOp(
      { mailboxes: [INBOX], unread: false },
      {
        kind: "trash",
      },
    );
    expect(trashed.mailboxes).toEqual([TRASH]);
    expect(primaryMailAction(trashed.mailboxes)).toEqual({
      op: "move-to-inbox",
      label: "Restore",
    });
    expect(applyMailOp(trashed, { kind: "move-to-inbox" }).mailboxes).toEqual([
      INBOX,
    ]);
  });

  test("a thread with a message in the inbox is Done, whatever else its messages are in", () => {
    // One message in the inbox, a later reply filed as spam (or deleted).
    for (const other of ["role:spam", TRASH]) {
      expect(primaryMailAction([INBOX, other]).op).toBe("archive");
    }
    expect(primaryMailAction(["role:spam"]).op).toBe("not-spam");
  });

  test("undo restores each thread as it was, grouped, and skips what did not move", () => {
    const undo = undoMailOp({ kind: "archive" }, [
      { id: "a", facts: { mailboxes: [INBOX], unread: false } },
      { id: "b", facts: { mailboxes: [INBOX, "L"], unread: true } },
      { id: "c", facts: { mailboxes: ["L"], unread: false } },
    ]);
    expect(undo).toEqual([
      { op: { kind: "labels", add: [INBOX], remove: [] }, ids: ["a", "b"] },
    ]);
    expect(
      undoMailOp({ kind: "read", unread: false }, [
        { id: "a", facts: { mailboxes: [], unread: true } },
        { id: "b", facts: { mailboxes: [], unread: false } },
      ]),
    ).toEqual([{ op: { kind: "read", unread: true }, ids: ["a"] }]);
  });
});
