import { useEffect, useRef, useState, type ReactNode } from "react";
import { transient } from "@plugins/primitives/plugins/kept-state/core";
import {
  Button,
  ControlSizeProvider,
  Input,
  cn,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { growClass } from "@plugins/primitives/plugins/css/plugins/grow/web";
import { focusElement } from "@plugins/primitives/plugins/dom/plugins/scroll-reveal/web";
import { IconButton } from "@plugins/primitives/plugins/icon-button/web";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import { Cluster } from "@plugins/primitives/plugins/css/plugins/cluster/web";
import { Fill } from "@plugins/primitives/plugins/css/plugins/fill/web";
import { Center } from "@plugins/primitives/plugins/css/plugins/center/web";
import { rigidClass } from "@plugins/primitives/plugins/css/plugins/rigid/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import { SenderAvatar } from "@plugins/apps/plugins/mail/plugins/avatars/web";
import {
  avatarColor,
  initials,
} from "@plugins/apps/plugins/mail/plugins/avatars/core";
import {
  isMe,
  isNoReplyAddress,
  repliesGoElsewhere,
  type Participant,
} from "@plugins/apps/plugins/mail/plugins/provider/core";
import {
  answerRecipients,
  formatRecipientPieces,
  recipientPieces,
  type AnswerKind,
  type AnswerSource,
  type DraftContent,
  type RecipientPiece,
} from "../../core";
import type { DraftEditor } from "../internal/use-draft";

const removeIcon = symbol("close");
const warningIcon = symbol("warning");
const listIcon = symbol("group");

/** The recipient fields, in order. */
const FIELDS = ["to", "cc", "bcc"] as const;
type Field = (typeof FIELDS)[number];
const LABELS: Record<Field, string> = { to: "To", cc: "Cc", bcc: "Bcc" };

/** How many chips a field shows before it folds the rest into `+N more`. */
const SHOWN_MAX = 4;

/**
 * What a draft answers, for what its chips and notes say: the answered
 * message (its Reply-To, the list it came through) and the account's address.
 * Null for a new message.
 */
export type AnsweredMessage = { source: AnswerSource; me: string | null };

const lower = (a: string) => a.toLowerCase();

/** Every address a draft's fields hold, lowercased. */
function addressesOf(content: DraftContent): Set<string> {
  return new Set(
    FIELDS.flatMap((f) =>
      recipientPieces(content[f]).flatMap((p) =>
        p.kind === "address" ? [lower(p.participant.address)] : [],
      ),
    ),
  );
}

/** Whether any field holds text that is not an address (`recipientPieces`' invalid piece). */
export function hasInvalidRecipient(content: DraftContent): boolean {
  return FIELDS.some((f) =>
    recipientPieces(content[f]).some((p) => p.kind === "invalid"),
  );
}

type ChipTone =
  | { kind: "plain" }
  | { kind: "list" }
  | { kind: "warning"; why: string }
  | { kind: "danger"; why: string };

/** What one chip says of its address: not an address, a Reply-To of another organisation, an automated address, the list. */
function toneOf(
  piece: RecipientPiece,
  answered: AnsweredMessage | null,
): ChipTone {
  if (piece.kind === "invalid")
    return { kind: "danger", why: "Not an email address. Click to edit" };
  const a = lower(piece.participant.address);
  const source = answered?.source ?? null;
  const elsewhere = source === null ? null : repliesGoElsewhere(source);
  if (
    elsewhere?.otherOrg === true &&
    elsewhere.to.some((p) => lower(p.address) === a)
  ) {
    return {
      kind: "danger",
      why: "The sender asked for replies to go here, another organisation than theirs",
    };
  }
  if (isNoReplyAddress(a))
    return {
      kind: "warning",
      why: "An automated address: nobody reads replies to it",
    };
  if (source?.listPost != null && lower(source.listPost.address) === a)
    return { kind: "list" };
  return { kind: "plain" };
}

/** The initials disc a chip shows while (or when) no picture is known. */
function ChipAvatar({ p }: { p: Participant }): ReactNode {
  const disc = (
    <Center
      axis="both"
      aria-hidden
      className={cn("size-5 rounded-full text-white", rigidClass())}
      style={{ backgroundColor: avatarColor(p.name ?? p.address) }}
    >
      <Text variant="tag" className="font-semibold">
        {initials(p.name, p.address)}
      </Text>
    </Center>
  );
  return (
    <SenderAvatar
      address={p.address}
      className={cn("size-5", rigidClass())}
      fallback={disc}
    />
  );
}

/** One recipient: its picture (or what is worth noticing), name, address, and its remove. */
function Chip({
  piece,
  tone,
  onRemove,
  onEdit,
}: {
  piece: RecipientPiece;
  tone: ChipTone;
  onRemove: () => void;
  onEdit: () => void;
}): ReactNode {
  const label =
    piece.kind === "invalid" ? piece.text : piece.participant.address;
  const name =
    piece.kind === "address" &&
    piece.participant.name !== null &&
    piece.participant.name !== piece.participant.address
      ? piece.participant.name
      : null;
  const flagged = tone.kind === "danger" || tone.kind === "warning";
  return (
    <Line
      className={cn(
        "max-w-full gap-xs rounded-full p-px",
        tone.kind === "danger"
          ? "bg-destructive/15 text-destructive"
          : tone.kind === "warning"
            ? "bg-warning/15 text-warning"
            : "bg-muted text-foreground",
        piece.kind === "invalid" &&
          "cursor-text ring-1 ring-destructive/45 ring-inset",
      )}
      title={flagged ? tone.why : label}
      onClick={piece.kind === "invalid" ? onEdit : undefined}
    >
      {flagged ? (
        <Center axis="both" className={cn("size-5", rigidClass())}>
          <Icon icon={warningIcon} className="size-3.5" />
        </Center>
      ) : tone.kind === "list" ? (
        <Center
          axis="both"
          className={cn(
            "size-5 rounded-control bg-primary/20 text-primary-text",
            rigidClass(),
          )}
        >
          <Icon icon={listIcon} className="size-3" />
        </Center>
      ) : piece.kind === "address" ? (
        <ChipAvatar p={piece.participant} />
      ) : null}
      {name !== null ? (
        <Text
          variant="label"
          className={cn("font-semibold whitespace-nowrap", rigidClass())}
        >
          {name}
        </Text>
      ) : null}
      <Text
        variant="label"
        className={cn(
          "truncate",
          !flagged && name !== null && "text-muted-foreground",
        )}
      >
        {label}
      </Text>
      <IconButton
        icon={removeIcon}
        label={`Remove ${label}`}
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
      />
    </Line>
  );
}

/**
 * One recipient field (To, Cc or Bcc): its chips, then an input — what is
 * typed becomes a chip on Enter, Tab, `,` / `;`, or leaving the field (a
 * piece that is not an address stays as a red chip, a click puts it back to
 * edit); Backspace in the empty input takes the last chip back. Past
 * `SHOWN_MAX` the rest fold into `+N more`. The field's text stays the
 * draft's (`recipientPieces` / `formatRecipientPieces`), so saves, the
 * mirror and the send read it as before.
 */
function RecipientField({
  editor,
  field,
  answered,
  trailing,
  autoFocus,
}: {
  editor: DraftEditor;
  field: Field;
  answered: AnsweredMessage | null;
  trailing?: ReactNode;
  autoFocus?: boolean;
}): ReactNode {
  const [typed, setTyped] = useState("");
  const [wide, setWide] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const pieces = recipientPieces(editor.content[field]);
  // What is typed, read by `commit` from any handler (a blur, a send).
  const typedRef = useRef("");

  const write = (next: readonly RecipientPiece[]) =>
    editor.update({ [field]: formatRecipientPieces(next) });

  /** What is typed, as chips (an address already in a field is not added twice). */
  const commit = () => {
    const text = typedRef.current;
    if (text.trim() === "") return;
    const known = addressesOf(editor.latest());
    const current = recipientPieces(editor.latest()[field]);
    const added = recipientPieces(text).filter((p) => {
      if (p.kind === "invalid") return true;
      const a = lower(p.participant.address);
      if (known.has(a)) return false;
      known.add(a);
      return true;
    });
    typedRef.current = "";
    setTyped("");
    write([...current, ...added]);
  };

  // A send, a save or a switch commits what is typed first.
  useEffect(() => editor.onCommit(commit));

  const shown =
    wide || pieces.length <= SHOWN_MAX
      ? pieces
      : pieces.slice(0, SHOWN_MAX - 1);
  const hidden = pieces.length - shown.length;
  return (
    <ControlSizeProvider size="xs">
      <Stack direction="row" align="start" gap="smd" className="py-2xs">
        <Line className={cn("min-h-6 w-7", rigidClass())}>
          <Text variant="label" tone="faint">
            {LABELS[field]}
          </Text>
        </Line>
        <Fill>
          <Cluster
            gap="2xs"
            className="min-h-6 cursor-text"
            onClick={(e) => {
              if (e.target === e.currentTarget)
                focusElement(input.current, { reveal: true });
            }}
          >
            {shown.map((p, i) => (
              <Chip
                key={`${i}:${p.kind === "address" ? p.participant.address : p.text}`}
                piece={p}
                tone={toneOf(p, answered)}
                onRemove={() => {
                  write(pieces.filter((_, j) => j !== i));
                  focusElement(input.current, { reveal: true });
                }}
                onEdit={() => {
                  if (p.kind !== "invalid") return;
                  write(pieces.filter((_, j) => j !== i));
                  typedRef.current = p.text;
                  setTyped(p.text);
                  focusElement(input.current, { reveal: true });
                }}
              />
            ))}
            {hidden > 0 ? (
              <Button
                variant="ghost"
                shape="pill"
                tooltip={pieces
                  .slice(shown.length)
                  .map((p) =>
                    p.kind === "address" ? p.participant.address : p.text,
                  )
                  .join(", ")}
                onClick={() => {
                  setWide(true);
                  focusElement(input.current, { reveal: true });
                }}
              >
                +{hidden} more
              </Button>
            ) : null}
            <Input
              ref={input}
              bare
              name={LABELS[field]}
              aria-label={LABELS[field]}
              autoFocus={autoFocus}
              autoComplete="off"
              spellCheck={false}
              className={cn(
                growClass(),
                "min-w-12 bg-transparent text-foreground outline-none",
              )}
              keep={transient("committed into the draft's recipients as chips")}
              value={typed}
              onChange={(e) => {
                const v = e.currentTarget.value;
                typedRef.current = v;
                setTyped(v);
                if (/[,;]\s*$/.test(v)) commit();
              }}
              onKeyDown={(e) => {
                if (
                  (e.key === "Enter" || e.key === "Tab") &&
                  !(e.metaKey || e.ctrlKey) &&
                  typed.trim() !== ""
                ) {
                  e.preventDefault();
                  commit();
                } else if (
                  e.key === "Backspace" &&
                  typed === "" &&
                  pieces.length > 0
                ) {
                  e.preventDefault();
                  const last = pieces.at(-1)!;
                  write(pieces.slice(0, -1));
                  const text =
                    last.kind === "invalid"
                      ? last.text
                      : formatRecipientPieces([last]);
                  typedRef.current = text;
                  setTyped(text);
                }
              }}
              onBlur={commit}
            />
          </Cluster>
        </Fill>
        {trailing}
      </Stack>
    </ControlSizeProvider>
  );
}

/**
 * The To / Cc / Bcc fields: To always, Cc and Bcc when they hold someone or
 * once asked for (the buttons at the end of To).
 */
export function RecipientFields({
  editor,
  answered,
  autoFocus,
  className,
}: {
  editor: DraftEditor;
  answered: AnsweredMessage | null;
  autoFocus?: boolean;
  className?: string;
}): ReactNode {
  const [asked, setAsked] = useState<ReadonlySet<Field>>(new Set());
  const open = FIELDS.filter(
    (f) => f === "to" || editor.content[f].trim() !== "" || asked.has(f),
  );
  const closed = FIELDS.filter((f) => !open.includes(f));
  return (
    <Stack gap="none" className={className}>
      {open.map((f) => (
        <RecipientField
          key={f}
          editor={editor}
          field={f}
          answered={answered}
          autoFocus={autoFocus === true && f === "to"}
          trailing={
            f === "to" && closed.length > 0 ? (
              <Line className={cn("gap-px", rigidClass())}>
                {closed.map((c) => (
                  <Button
                    key={c}
                    variant="ghost"
                    tooltip={`Add ${LABELS[c]} recipients`}
                    onClick={() => setAsked(new Set([...asked, c]))}
                  >
                    {LABELS[c]}
                  </Button>
                ))}
              </Line>
            ) : null
          }
        />
      ))}
    </Stack>
  );
}

/** One notice under the recipients: what is worth knowing before sending, and the one action that resolves it. */
function Note({
  tone,
  children,
  action,
}: {
  tone: "warning" | "danger" | "info";
  children: ReactNode;
  action?: ReactNode;
}): ReactNode {
  return (
    <Line
      className={cn(
        "min-h-8 gap-smd rounded-control py-xs pr-xs pl-smd",
        tone === "danger"
          ? "bg-destructive/10"
          : tone === "info"
            ? "bg-primary/10"
            : "bg-warning/10",
      )}
    >
      <Icon
        icon={tone === "info" ? listIcon : warningIcon}
        className={cn(
          "size-3.5",
          rigidClass(),
          tone === "danger"
            ? "text-destructive"
            : tone === "info"
              ? "text-primary-text"
              : "text-warning",
        )}
      />
      <Fill>
        <Text variant="caption" tone="muted">
          {children}
        </Text>
      </Fill>
      {action}
    </Line>
  );
}

const firstName = (p: Participant) =>
  p.name === null ? p.address : (p.name.split(/\s+/)[0] ?? p.name);

/**
 * What the recipients warn of before a send, each with the action that
 * resolves it:
 * - an address that is not one (all editors): send is refused until fixed;
 * - Reply all to a message the account is not named on (a Bcc, an alias):
 *   the others learn it got it — Reply to the sender only;
 * - an automated address: nobody reads the reply — Forward instead;
 * - Reply to list: everyone on it gets it — Reply to the sender only.
 */
export function RecipientNotes({
  editor,
  answered,
  kind,
  onKind,
}: {
  editor: DraftEditor;
  answered: AnsweredMessage | null;
  /** What the draft answers as (null: a new message). */
  kind: AnswerKind | null;
  /** Switches it (the reply box); absent where it cannot switch (a compose window). */
  onKind?: (kind: AnswerKind) => void;
}): ReactNode {
  const notes: ReactNode[] = [];
  const content = editor.content;
  if (hasInvalidRecipient(content)) {
    notes.push(
      <Note key="invalid" tone="danger">
        Fix or remove the address in red to send.
      </Note>,
    );
  }
  const source = answered?.source ?? null;
  const me = answered?.me ?? null;
  const sender = source?.from ?? null;
  const only =
    onKind !== undefined && sender !== null ? (
      <Button variant="secondary" onClick={() => onKind("reply")}>
        Reply to {firstName(sender)} only
      </Button>
    ) : undefined;
  if (
    kind === "reply-all" &&
    source !== null &&
    me !== null &&
    source.listPost === null &&
    !(sender !== null && isMe(sender, me)) &&
    ![...source.to, ...source.cc].some((p) => isMe(p, me))
  ) {
    const others = answerRecipients("reply-all", source, me).cc;
    const named = others.slice(0, 2).map(firstName).join(" and ");
    const rest = others.length > 2 ? ` and ${others.length - 2} more` : "";
    notes.push(
      <Note key="bcc" tone="warning" action={only}>
        You are not in To or Cc. Replying all shows {named}
        {rest} that you received this.
      </Note>,
    );
  }
  const automated = FIELDS.flatMap((f) => recipientPieces(content[f])).find(
    (p) => p.kind === "address" && isNoReplyAddress(p.participant.address),
  );
  if (automated !== undefined && automated.kind === "address") {
    notes.push(
      <Note
        key="no-reply"
        tone="warning"
        action={
          onKind !== undefined && kind !== "forward" ? (
            <Button variant="secondary" onClick={() => onKind("forward")}>
              Forward instead
            </Button>
          ) : undefined
        }
      >
        {automated.participant.address} is automated: nobody will read a reply.
      </Note>,
    );
  }
  if (kind === "reply-list" && source?.listPost != null) {
    notes.push(
      <Note key="list" tone="info" action={only}>
        Goes to everyone on {source.listPost.name ?? source.listPost.address}.
      </Note>,
    );
  }
  if (notes.length === 0) return null;
  return (
    <ControlSizeProvider size="xs">
      <Stack gap="xs" className="pt-xs">
        {notes}
      </Stack>
    </ControlSizeProvider>
  );
}
