import { z } from "zod";
import { entityRef } from "@plugins/infra/plugins/entities/core";
import { nullable, type FieldsRecord } from "@plugins/fields/core";
import {
  enumTextField,
  textField,
} from "@plugins/fields/plugins/text/plugins/config/core";
import { dateField } from "@plugins/fields/plugins/date/plugins/config/core";
import { boolField } from "@plugins/fields/plugins/bool/plugins/config/core";
import {
  liveCollection,
  liveValue,
  type LiveRowsCollection,
} from "@plugins/network/plugins/live/core";
import { defineEndpoint } from "@plugins/infra/plugins/endpoints/core";
import { ResortStateSchema } from "./resort";
import { externalIdField } from "@plugins/ids/core";
import {
  MAIL_BUNDLE_IDS,
  MAIL_BUNDLES,
  MAIL_SORT_BY,
} from "@plugins/apps/plugins/mail/plugins/sorting/core";

// The sorting check (Mail v2 design §5): a sample of the user's sorted mail,
// each message checked by hand — its bundle, whether it needs them, and its
// fact — so the sorter is measured before the Inbox hides anything.

/** Why a message is in the sample: it needs the user, it carries a fact, or its bundle's share. */
export const SAMPLE_STRATA = ["needs", "fact", "bundle"] as const;
export type SampleStratum = (typeof SAMPLE_STRATA)[number];

/** At most this many messages per bundle (besides every needs-you and fact one). */
export const SAMPLE_PER_BUNDLE = 15;
/** The Inbox threads read for a sample: its newest received message each. */
export const SAMPLE_POOL_THREADS = 200;
/** A sample never holds more than its pool. */
export const SAMPLE_MAX = SAMPLE_POOL_THREADS;

const BUNDLE_OPTIONS = Object.fromEntries(
  MAIL_BUNDLES.map((b) => [b.id, { label: b.label }]),
) as Record<(typeof MAIL_BUNDLE_IDS)[number], { label: string }>;

/**
 * One sampled message: the sort as it was when the sample was drawn (a
 * snapshot, so the check measures that sort even if it moves later), and
 * the user's answer — the right bundle, whether it really needs them, and
 * whether its fact is exactly right. `reviewedAt` null: not checked yet.
 */
export const sortReviewFields = {
  id: externalIdField({
    reason:
      "the mail provider's message id (Gmail's), one row per sampled message",
  }),
  accountId: textField(),
  threadId: textField(),
  subject: textField({ label: "Subject", primary: true }),
  from: textField({ label: "From" }),
  receivedAt: dateField({ label: "Received" }),
  stratum: enumTextField(SAMPLE_STRATA, {
    label: "Picked for",
    options: {
      needs: { label: "Needs you" },
      fact: { label: "Has a fact" },
      bundle: { label: "Its bundle" },
    },
  }),
  sortBundle: enumTextField(MAIL_BUNDLE_IDS, {
    label: "Bundle",
    options: BUNDLE_OPTIONS,
  }),
  sortNeeds: boolField({ label: "Needs you" }),
  sortBy: enumTextField(MAIL_SORT_BY, {
    label: "Sorted by",
    options: {
      rule: { label: "Rule" },
      memo: { label: "Sender memo" },
      model: { label: "Model" },
      user: { label: "You" },
      given: { label: "Given with the mail" },
    },
  }),
  sortRule: nullable(textField({ label: "Rule" })),
  factText: nullable(textField({ label: "Fact" })),
  bundle: nullable(
    enumTextField(MAIL_BUNDLE_IDS, {
      label: "Right bundle",
      options: BUNDLE_OPTIONS,
    }),
  ),
  needs: nullable(boolField({ label: "Really needs you" })),
  factOk: nullable(boolField({ label: "Fact right" })),
  reviewedAt: nullable(dateField({ label: "Checked" })),
  drawnAt: dateField({ label: "Drawn" }),
} satisfies FieldsRecord;

/** The `mail_sort_reviews` entity (user data: kept in backups and forks). */
export const mailSortReviewsEntityRef = entityRef(
  "mail_sort_reviews",
  sortReviewFields,
);

/** The sample, every message of it (at most {@link SAMPLE_MAX}), newest first. */
export const mailSortSample = liveCollection("mail-sorting-check.sample", {
  from: mailSortReviewsEntityRef,
  pick: [
    "subject",
    "from",
    "receivedAt",
    "stratum",
    "sortBundle",
    "sortNeeds",
    "sortBy",
    "factText",
    "reviewedAt",
  ],
  carry: {
    pick: [
      "id",
      "accountId",
      "threadId",
      "sortRule",
      "bundle",
      "needs",
      "factOk",
      "drawnAt",
    ],
  },
  baseExposures: false,
  id: "id",
  all: { orderBy: [["receivedAt", "desc"]], max: SAMPLE_MAX },
});

export type SortReviewRow =
  typeof mailSortSample extends LiveRowsCollection<infer R> ? R : never;

/** Where a sample stands. */
export const SortCheckStatusSchema = z.discriminatedUnion("kind", [
  /** No sample drawn yet. */
  z.object({ kind: z.literal("none") }),
  /**
   * Being drawn: the Inbox's newest threads read in full (`read` of `pool`,
   * null while the list is still being read), and their messages sorted
   * (`sorted`, `failed`) — the sample is picked once none is still sorting.
   */
  z.object({
    kind: z.literal("drawing"),
    startedAt: z.iso.datetime(),
    pool: z.number().int().nullable(),
    read: z.number().int(),
    messages: z.number().int(),
    sorted: z.number().int(),
    failed: z.number().int(),
    error: z.string().nullable(),
  }),
  /** Picked: the sample is the collection's rows. */
  z.object({
    kind: z.literal("ready"),
    startedAt: z.iso.datetime(),
    pickedAt: z.iso.datetime(),
    /** Pool messages the model could not sort (left out of the sample). */
    failed: z.number().int(),
    /** The latest re-sort (null: never re-sorted). */
    resort: ResortStateSchema.nullable(),
  }),
]);
export type SortCheckStatus = z.infer<typeof SortCheckStatusSchema>;

export const mailSortCheckStatus = liveValue("mail-sorting-check.status", {
  schema: SortCheckStatusSchema,
});

/**
 * Draw a sample: the Inbox's newest {@link SAMPLE_POOL_THREADS} threads are
 * read and sorted, then ~150 of their messages picked. `replace`: a sample
 * already drawn (and its answers) is dropped first; without it, one already
 * drawn or drawing is refused (409).
 */
export const drawSortSample = defineEndpoint({
  route: "POST /api/mail/sorting-check/draw",
  body: z.object({ replace: z.boolean() }),
  response: z.object({}),
  // Sorting runs the model through Claude Code, on the computer.
  needsMachine: { feature: "Mail sorting check" },
});

/** The user's answer for one sampled message (written again to change it). */
export const reviewSortSample = defineEndpoint({
  route: "POST /api/mail/sorting-check/review",
  body: z.object({
    id: z.string().min(1),
    bundle: z.enum(MAIL_BUNDLE_IDS),
    needs: z.boolean(),
    /** Null: the message carries no fact. */
    factOk: z.boolean().nullable(),
  }),
  response: z.object({}),
});
