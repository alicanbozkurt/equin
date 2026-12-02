import { useState, type ReactNode } from "react";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { DataView, type DataViewFoldGroup, type FieldDef } from "../../web";
import { defineDataView, type DataViewLockedView } from "../../core";

/**
 * `fold.by` over a mail-like feed: the Inbox view groups by day and folds
 * every row that does not need you into one row per Bundle, at its newest
 * row, opening in place. Mail without a bundle, and mail that needs you,
 * stay rows of their own. Display → Fold rows switches it ("One row per").
 * A click selects a mail (the one a reader would show): a fold row holding it
 * is drawn open, and a press on it still folds it.
 */

interface Mail {
  id: string;
  from: string;
  subject: string;
  at: Date;
  bundle: string | null;
  needsYou: boolean;
}

const HOUR = 3_600_000;
/** Hours before now — the sections read Today / Yesterday / earlier at any
 *  time the exhibit is opened. */
const ago = (hours: number): Date => new Date(Date.now() - hours * HOUR);

const MAIL: Mail[] = [
  {
    id: "m1",
    from: "Ana Ruiz",
    subject: "Dinner on Friday?",
    at: ago(0.3),
    bundle: null,
    needsYou: true,
  },
  {
    id: "m2",
    from: "GitHub",
    subject: "[equin] PR #412: fold rows by a field",
    at: ago(0.8),
    bundle: "code",
    needsYou: false,
  },
  {
    id: "m3",
    from: "The Browser",
    subject: "Five things worth reading",
    at: ago(1.5),
    bundle: "news",
    needsYou: false,
  },
  {
    id: "m4",
    from: "GitHub",
    subject: "[equin] CI passed on main",
    at: ago(2.2),
    bundle: "code",
    needsYou: false,
  },
  {
    id: "m5",
    from: "Bank",
    subject: "Your statement is ready",
    at: ago(3),
    bundle: "money",
    needsYou: false,
  },
  {
    id: "m6",
    from: "Leo Park",
    subject: "Re: the lease",
    at: ago(26),
    bundle: null,
    needsYou: true,
  },
  {
    id: "m7",
    from: "GitHub",
    subject: "[equin] Review requested on #409",
    at: ago(27),
    bundle: "code",
    needsYou: true,
  },
  {
    id: "m8",
    from: "Weekly Digest",
    subject: "This week in design",
    at: ago(29),
    bundle: "news",
    needsYou: false,
  },
  {
    id: "m9",
    from: "Airline",
    subject: "Your trip receipt",
    at: ago(30),
    bundle: "money",
    needsYou: false,
  },
  {
    id: "m10",
    from: "Studio",
    subject: "Salsa class moved to Sat",
    at: ago(31),
    bundle: null,
    needsYou: false,
  },
  {
    id: "m11",
    from: "GitHub",
    subject: "[equin] Release v2026.11.28",
    at: ago(75),
    bundle: "code",
    needsYou: false,
  },
  {
    id: "m12",
    from: "Morning Brew",
    subject: "Markets, briefly",
    at: ago(80),
    bundle: "news",
    needsYou: false,
  },
];

const FIELDS: FieldDef<Mail>[] = [
  {
    id: "from",
    label: "From",
    type: "text",
    value: (m) => m.from,
    primary: true,
  },
  { id: "subject", label: "Subject", type: "text", value: (m) => m.subject },
  { id: "at", label: "Date", type: "date", value: (m) => m.at },
  {
    id: "bundle",
    label: "Bundle",
    type: "enum",
    value: (m) => m.bundle,
    options: [
      {
        value: "code",
        label: "Code",
        icon: symbol("code"),
        tint: "--categorical-3",
      },
      {
        value: "news",
        label: "Newsletters",
        icon: symbol("article"),
        tint: "--categorical-4",
      },
      {
        value: "money",
        label: "Money",
        icon: symbol("payments"),
        tint: "--categorical-2",
      },
    ],
  },
  {
    id: "needsYou",
    label: "Needs you",
    type: "bool",
    value: (m) => m.needsYou,
  },
];

const INBOX: readonly DataViewLockedView[] = [
  {
    id: "inbox",
    name: "Inbox",
    icon: symbol("inbox"),
    view: {
      type: "list",
      groupBy: { fieldId: "at", groupingId: "smart" },
      // The bundle is the fold row's; who needs you, the keep rule's.
      sort: [{ fieldId: "at", direction: "desc" }],
      properties: [
        { id: "from" },
        { id: "subject" },
        { id: "at" },
        { id: "bundle", hidden: true },
        { id: "needsYou", hidden: true },
      ],
      fold: {
        by: "bundle",
        keep: {
          kind: "group",
          id: "keep",
          conjunction: "and",
          children: [
            {
              kind: "rule",
              id: "needs",
              fieldId: "needsYou",
              operatorId: "is",
              value: true,
            },
          ],
        },
      },
    },
  },
];

const EXHIBIT = defineDataView("primitives.data-view.exhibit.fold-by");

/** What a fold row says beyond its value and count: who wrote. */
function senders(group: DataViewFoldGroup<Mail>): ReactNode {
  return [...new Set(group.rows.map((m) => m.from))].slice(0, 3).join(", ");
}

export default function FoldByExhibit(): ReactNode {
  const [selected, setSelected] = useState<string | undefined>(undefined);
  return (
    <DataView<Mail>
      rows={MAIL}
      fields={FIELDS}
      rowKey={(m) => m.id}
      storageKey={EXHIBIT}
      views={["list"]}
      defaultView="list"
      viewEdits={{ mode: "draft", home: "inbox", locked: INBOX }}
      // A mail row: who, then what about on one line, when at the edge.
      place={{ subject: "line2", at: "edge" }}
      foldBy={{ renderSummary: senders }}
      selectedRowId={selected}
      onRowActivate={(m) => setSelected(m.id)}
      emptyState="No mail."
    />
  );
}
