import { z } from "zod";
import { nullable } from "@plugins/fields/core";
import { boolField } from "@plugins/fields/plugins/bool/plugins/config/core";
import { byteSizeField } from "@plugins/fields/plugins/byte-size/plugins/config/core";
import { dateField } from "@plugins/fields/plugins/date/plugins/config/core";
import { durationField } from "@plugins/fields/plugins/duration/plugins/config/core";
import { intField } from "@plugins/fields/plugins/int/plugins/config/core";
import {
  enumTextField,
  textField,
} from "@plugins/fields/plugins/text/plugins/config/core";
import { liveValue, rowKind } from "@plugins/network/plugins/live/core";
import { cappedList } from "@plugins/packages/plugins/list-bound/core";
import { SshFailureKindSchema } from "@plugins/infra/plugins/ssh/core";

/**
 * The journal entries one read asks the box for: the newest this many
 * `equin-inspect` entries (a start and an end per command). The box's journald
 * retention is the window's other bound.
 */
export const AUDIT_ENTRY_LIMIT = 1000;

/** At most this many commands in one read (each has a start entry). */
export const AUDIT_COMMAND_MAX = AUDIT_ENTRY_LIMIT;

/** A command's text is cut past this many characters (`commandCut`). */
export const AUDIT_COMMAND_TEXT_MAX = 4000;

/**
 * The conversation field this tab's own reads carry on the box: the tab reads
 * the journal with the inspect key, so each read is itself an audited command.
 * Shown, never hidden — any caller can claim any attribution, so hiding a
 * marker would let a command hide behind it.
 */
export const AGENT_ACCESS_TAB_ATTRIBUTION = "deploy-app-agent-access";

/** How a command ended, as its start and end entries tell. */
export const AUDIT_OUTCOMES = ["ok", "failed", "killed", "no-end"] as const;
export type AuditOutcome = (typeof AUDIT_OUTCOMES)[number];

/**
 * Who wrote a command's entries, by journald's `_UID` (set from the sender's
 * credentials, never by the sender): the inspect account, or another account
 * on the box — any account can write `SYSLOG_IDENTIFIER=equin-inspect`, so
 * such a row is shown, flagged, never dropped.
 */
export const AUDIT_WRITERS = ["inspect", "other"] as const;

/** One command as the box recorded it: its start entry, and its end entry when one was found. */
export const AuditCommandSchema = z.object({
  /** The start entry's journal cursor: unique on the box. */
  id: z.string(),
  startedAtMs: z.number(),
  /** `INSPECT_CONVERSATION`: a conversation id, `-` (no agent session), `unattributed` (a raw ssh with the key) or {@link AGENT_ACCESS_TAB_ATTRIBUTION}. */
  conversation: z.string(),
  command: z.string(),
  commandCut: z.boolean(),
  sha256: z.string(),
  writer: z.enum(AUDIT_WRITERS),
  /** The start entry's `_UID`; null when the box sent none. */
  writerUid: z.string().nullable(),
  outcome: z.enum(AUDIT_OUTCOMES),
  exitCode: z.number().int().nullable(),
  durationMs: z.number().nullable(),
  stdoutBytes: z.number().nullable(),
});
export type AuditCommand = z.infer<typeof AuditCommandSchema>;

/** Why the box's audit could not be read. */
export const AUDIT_UNREADABLE_REASONS = [
  "deployment-missing",
  "stand-in",
  "server-missing",
  "host-unpinned",
  "no-inspect-key",
  "ssh-failed",
  "no-exit-trailer",
  "journal-failed",
] as const;

export const AgentAccessAuditSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("read"),
    serverName: z.string(),
    readAtMs: z.number(),
    /** Newest first. */
    commands: cappedList(AuditCommandSchema, { max: AUDIT_COMMAND_MAX }),
    /** The read hit {@link AUDIT_ENTRY_LIMIT}: the box holds older entries than these. */
    windowFull: z.boolean(),
    /** Entries the read skipped: JSON of no journal entry's shape. */
    skippedEntries: z.number().int(),
    /** The oldest entry the box returned, or null when it returned none. */
    oldestAtMs: z.number().nullable(),
  }),
  z.object({
    kind: z.literal("unreadable"),
    reason: z.enum(AUDIT_UNREADABLE_REASONS),
    sshFailure: SshFailureKindSchema.nullable(),
    message: z.string(),
  }),
]);
export type AgentAccessAudit = z.infer<typeof AgentAccessAuditSchema>;

/**
 * The commands agents ran on a deployment's box as `equin-inspect`, read from
 * the box's journal itself when a reader asks — on mount and on the tab's
 * Refresh (`refresh()`). The box is the record (design §4): no local copy
 * that could disagree with it, and no change signal reaches this computer
 * from the box's journal, so nothing is pushed.
 */
export const agentAccessAudit = liveValue("deploy.box-access.audit", {
  schema: AgentAccessAuditSchema,
  params: ["deploymentId"],
  load: "snapshot",
});

/** A command as a row of the tab's DataView (rows assembled in the browser from {@link agentAccessAudit}). */
export const auditCommandRow = rowKind("deploy.box-access.audit-command", {
  fields: {
    startedAt: dateField({ label: "Started" }),
    command: textField({ label: "Command", primary: true }),
    conversation: textField({ label: "Conversation" }),
    outcome: enumTextField(AUDIT_OUTCOMES, {
      label: "Outcome",
      options: {
        ok: { label: "Exit 0", variant: "success", quiet: true },
        failed: { label: "Non-zero exit", variant: "attention" },
        killed: {
          label: "Killed",
          variant: "failed",
          hint: "Killed at the per-command time limit (exit 124 or 137)",
        },
        "no-end": {
          label: "No end entry",
          variant: "faint",
          hint: "Still running when the box was read (this tab's own read always is), or its end entry was not written",
        },
      },
    }),
    writer: enumTextField(AUDIT_WRITERS, {
      label: "Written by",
      options: {
        inspect: { label: "equin-inspect", quiet: true },
        other: {
          label: "Another account",
          variant: "failed",
          hint: "journald says another account on the server wrote this entry (its _UID is not equin-inspect's): it is not a command the inspect key ran",
        },
      },
    }),
    exitCode: nullable(intField({ label: "Exit code" })),
    durationMs: nullable(durationField({ label: "Duration" })),
    stdoutBytes: nullable(byteSizeField({ label: "Output" })),
  },
  carry: {
    fields: {
      id: textField(),
      commandCut: boolField(),
      sha256: textField(),
      writerUid: nullable(textField()),
    },
  },
  id: "id",
});
