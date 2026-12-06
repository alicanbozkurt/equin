# Mail: recipient chips, answer kinds switched in place, recipient warnings

## Context

The user could not see nor change who an inline reply goes to: the reply box
header only says "Reply to CJ Adams". The Mail prototype
(proto-1795656296-rtsmk5, scenes `#reply`, `#long-cc`, `#bcc-warning`,
`#mailing-list`, `#no-reply`, `#reply-to-risk`, `#forward-inline`, `#compose`,
`#forward`) now shows the answer, approved by the user:

- every recipient as a chip (avatar, name, address, ×), To / Cc / Bcc rows,
  a text input that turns what is typed into a chip, `+N more` past 4;
- the reply box head is one segmented control — Reply · Reply to list ·
  Reply all · Forward (only those that apply) — switching in place keeps the
  text and the recipients the person added;
- slim notices with one action: Bcc'd + Reply all ("Reply to X only"), Reply
  to list ("Reply to X only"), automated no-reply address ("Forward
  instead"), an address that is not one (red chip, send blocked);
- Reply all offered whenever it reaches someone Reply does not;
- the compose window uses the same chips.

User decisions (this conversation): **no autocomplete now** (no contacts source
exists — follow-up task); **forwarded content becomes a separate read-only
block** (not editable body text), so kinds switch cleanly; **read List-Post**
for Reply to list.

## Design

### 1. Recipients stay strings; chips are a view (no schema change)

`DraftContent.to/cc/bcc` stay recipient fields as typed — the mirror, send
validation (`parseAddressList`, 400 named) and drafts saved elsewhere keep
working. A new pure `recipientChips(text)` in `compose/core/internal/addresses.ts`
returns the pieces **in order** as `{ kind: "ok", participant } | { kind: "invalid", text }`
(refactor `parseAddressList` to be built on it, so there is one parser).
Editing a chip list writes back `formatAddressList` + the invalid pieces
verbatim. Duplicates across To/Cc/Bcc are refused at commit.

### 2. Answer kinds share one recipient rule (core)

Extract from `startFrom` (`compose/core/internal/reply.ts`) a pure
`answerRecipients(kind, source, me)` over
`{ from, to, cc, replyTo, listPost }` → `{ to, cc }`, kinds
`reply | reply-list | reply-all | forward`:
- `reply-list`: To = the List-Post address; Reply all of list mail keeps the list (it is in To).
- `answerKinds(source, me)`: the kinds that apply — `reply-list` when
  `listPost` is set, `reply-all` when its Cc is non-empty (replaces the
  reply box's `others > 1` count, so a single message to several people
  offers it).
Used by `startFrom` (server) and by the reply box (web), so both agree.
`DRAFT_KINDS` gains `reply-list`.

### 3. Forward: forwarded message as a block, not body

`startFrom("forward")` puts the forwarded header + content in
`quoteDocument` (header "---------- Forwarded message ---------" lines
instead of "On … wrote:") and leaves `body` empty. `messageParts` already
sends `quote` under the body (gmail_quote); a forward's block is shown
**open** (QuoteBlock gets `open` for forwards — no "…" fold). Old forward
drafts (body holds the forwarded text, quote null) keep working unchanged.

### 4. Switch kind in place: `POST /api/mail/drafts/:id/kind`

Body `{ kind, messageId, content }` (the reply box knows the answered
message; no new column). `outbox.switchKind` (pattern of `undoSend`,
`refusedWrite` for missing / not editing):
1. reads the source via `sourceMessage(threadId, messageId)`;
2. derives the old kind's recipients with `answerRecipients(row.kind, …)`;
   the person's own additions = current chips not in that set (by address);
3. sets the new kind's recipients + those additions, kind, `replyingTo`,
   `quoteDocument` (reply quote or forward block), subject (only when it is
   still the old derived one: `Re:` ↔ `Fwd:`), forwarded attachments of that
   source added for forward / removed when leaving it; body and uploads kept;
4. bumps revision (the mirror follows). Answers the draft; the editor
   re-seeds its recipient fields from it (`useDraftEditor` gets a
   `replaceRecipients/reseed` path; body untouched so the DocumentField is
   not remounted).
Inline forward: the reply box now starts `forward` in place too (Open in a
window still moves it).

### 5. List-Post read

`MessageContent.listPost: Participant | null` (provider core model) parsed
from `List-Post: <mailto:…>` (`NO` → null) in the Gmail full read
(`providers/gmail/server/internal/content.ts`), name from `List-Id`'s
phrase. Stored content schema (`cache/server/internal/stored-content.ts`)
defaults it to null (content stored before it: no Reply to list until
re-read). Every other `MessageContent` builder (fixtures / demo provider)
fills it. `ReaderMessageSchema` gains `listPost` and `bcc`-free
"`addressedToMe`" is derived client-side from to/cc.

### 6. Shared warning helpers

Move `orgDomain`, `repliesGoElsewhere`, `isMe` from
`reader/web/internal/recipients.ts` to `mail/shell/core` (or `reader/core`)
with their tests, re-used by reader and compose. New pure helpers in
compose core: `isNoReplyAddress(address)` and
`bccOnly(message, me)` (not from me, me in neither To nor Cc, not list mail).

### 7. Web components (`compose/web/components/recipients.tsx`, new)

- `RecipientField` (one row): label, chips, borderless input; Enter / Tab /
  `,` / `;` / blur commits; Backspace on empty removes the last; a red chip
  click puts its text back; `+N more` past 4; the To row carries Cc / Bcc
  buttons. Chip = `Badge shape="pill"`-like Line with `SenderAvatar`
  (fallback: shell `initials`/`avatarColor`), name, faint address,
  `IconButton` ×; tones: destructive (invalid, Reply-To on another org),
  warning (no-reply), list icon for the List-Post address.
- `RecipientFields` (To/Cc/Bcc) replaces `HeaderFields`' To/Cc/Bcc in the
  compose window and appears in `InlineReply` under its head.
- `RecipientNotes`: the notice line(s) (`bg-warning/15` wash like
  `Badge attention`, Fill text, rigid `Button` action).
- `InlineReply` head: `SegmentedControl variant="track"` (toggle-chip plugin,
  `ControlSizeProvider xs`, focus kept as in `DocumentFieldModeSwitch`) with
  `answerKinds`; Open in a window on the right.
- Send: `useSendDraft` blocks client-side when a field holds an invalid chip
  or none at all (focus the field; the server's 400 stays the backstop).
- `ReplyThread` widens with `replyTo`, `listPost`; `threads/web/panes.tsx`
  passes them (ReaderMessage has them).

## Critical files

- `apps/mail/plugins/compose/core/internal/{addresses,reply,draft}.ts` (+ tests)
- `apps/mail/plugins/compose/server/internal/outbox.ts`, `server/index.ts`
- `apps/mail/plugins/compose/web/components/{reply-box,draft-fields,compose-windows}.tsx`, new `recipients.tsx`, `web/internal/use-draft.ts`
- `apps/mail/plugins/provider/core/internal/model.ts`, `providers/gmail/server/internal/content.ts`, `cache/server/internal/stored-content.ts`
- `apps/mail/plugins/reader/core/internal/thread.ts` (+ the server read that fills it), `reader/web/internal/recipients.ts` (move)
- `apps/mail/plugins/threads/web/panes.tsx`
- compose `CLAUDE.md` (forward block, kind switch, chips)

## Verification

- `./equin test` on compose core: `recipientChips` order/invalid, `answerRecipients` per kind (list, reply-all with Reply-To, own message), `answerKinds`, forward block, `isNoReplyAddress`, `bccOnly`; outbox `switchKind` (additions kept, subject swap only when untouched, forwarded files in/out, refused when queued).
- `./equin build`, then drive the worktree Mail on fixture threads with `browser_*`: each prototype scene's case; send blocked on a red chip; switch Reply → Forward → Reply keeps text and added chip; compose window chips; Open in a window carries recipients.
- `register_before_after` for the reply box and compose window.

## Follow-ups (filed after push)

- Recipient autocomplete from a contacts source (user's call: later).
