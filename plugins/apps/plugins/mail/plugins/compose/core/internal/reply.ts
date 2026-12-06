import { decodeHtmlText } from "@plugins/infra/plugins/html-decode/core";
import type {
  MessageContent,
  Participant,
  SendIdentity,
} from "@plugins/apps/plugins/mail/plugins/provider/core";
import type { DateFormatter } from "@plugins/fields/plugins/date/plugins/format/core";
import { formatAddressList } from "./addresses";
import type { AnswerKind, DraftAttachment } from "./draft";
import { contentForest, forwardDocument, quoteDocument } from "./body";

/** What a reply or forward starts as, derived from the message it answers. */
export type DraftStartContent = {
  to: string;
  cc: string;
  subject: string;
  /** What the editor opens with: empty (the forwarded message is `quote`, so the person's text is theirs alone). */
  body: string;
  /** What is sent below the body, a document: a reply's quote (`quoteOf`) or a forward's forwarded message (`forwardDocument`). */
  quote: string | null;
  inReplyTo: string | null;
  references: string[];
  attachments: DraftAttachment[];
  /** Who the reply goes to and when they wrote, for the reply box's header. */
  replyingTo: { name: string; date: string } | null;
};

/** A message's body as plain text: its text part, else its HTML with the tags taken out. */
export function plainTextOf(m: Pick<MessageContent, "text" | "html">): string {
  if (m.text !== null) return m.text.content.replace(/\r\n?/g, "\n");
  if (m.html === null) return "";
  return htmlToPlainText(m.html.content);
}

/** HTML as plain text: the tags taken out, line breaks kept at `<br>` and block ends. */
export function htmlToPlainText(html: string): string {
  return decodeHtmlText(
    html
      .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1\s*>/gi, "")
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)\s*>/gi, "\n")
      .replace(/<[^>]*>/g, ""),
  )
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const lower = (p: Participant) => p.address.toLowerCase();

function uniqueExcept(
  list: readonly Participant[],
  except: ReadonlySet<string>,
): Participant[] {
  const seen = new Set(except);
  const out: Participant[] = [];
  for (const p of list) {
    if (seen.has(lower(p))) continue;
    seen.add(lower(p));
    out.push(p);
  }
  return out;
}

/**
 * The Message-IDs a header value holds (`<local@domain>` each), in order —
 * what a received In-Reply-To / References / Message-ID contributes to a
 * reply's threading. Anything else (a comment, a comma, an id with no `@`)
 * is left out, so a sender's odd header never makes a reply unbuildable.
 */
export function messageIdsIn(value: string | null): string[] {
  return value === null ? [] : (value.match(/<[^<>\s@]+@[^<>\s@]+>/g) ?? []);
}

/** `Re: ` / `Fwd: ` before a subject, unless it already says so. */
export function prefixedSubject(
  kind: "reply" | "forward",
  subject: string,
): string {
  const s = subject.trim();
  if (kind === "reply") return /^re:/i.test(s) ? s : `Re: ${s}`;
  return /^(fwd?|fw):/i.test(s) ? s : `Fwd: ${s}`;
}

function displayName(p: Participant | null): string {
  if (p === null) return "(unknown sender)";
  return p.name ?? p.address;
}

/** The answered message's date in the quote and forward header, in UTC with the zone named. */
function longDate(d: Date, fmt: DateFormatter): string {
  return fmt.dateTime(d, {
    weekday: "short",
    year: "always",
    timeZone: "UTC",
    zoneName: true,
  });
}

/**
 * The quote a reply carries below its body, as a document in Mail's dialect:
 * "On <date>, <who> wrote:", then what they wrote as one quote — read from its
 * HTML part when it has one, so the quote keeps the formatting the recipient
 * saw (bold, links, lists, colour), else from its text.
 */
export function quoteOf(m: MessageContent, fmt: DateFormatter): string {
  const who = m.from
    ? m.from.name
      ? `${m.from.name} <${m.from.address}>`
      : m.from.address
    : "someone";
  return quoteDocument(
    `On ${longDate(m.date, fmt)}, ${who} wrote:`,
    contentForest(m),
  );
}

/** What decides who an answer goes to: the answered message's addresses. */
export type AnswerSource = Pick<
  MessageContent,
  "from" | "to" | "cc" | "replyTo" | "listPost"
>;

/**
 * Who an answer to `source` goes to, written from `me` (the account's
 * address) — the one rule the server starts a draft with and the reply box
 * offers its kinds by:
 * - reply: the Reply-To (else the sender) — or, answering your own message,
 *   its recipients ("Follow up"), you left out unless it went to you alone;
 * - reply-list: the list it came through (`listPost`);
 * - reply-all: the reply's, plus every other To and Cc in Cc, you left out;
 * - forward: nobody yet.
 */
export function answerRecipients(
  kind: AnswerKind,
  source: AnswerSource,
  me: string,
): { to: Participant[]; cc: Participant[] } {
  if (kind === "forward") return { to: [], cc: [] };
  if (kind === "reply-list") {
    if (source.listPost === null) {
      throw new Error("Reply to list: this message came through no list.");
    }
    return { to: [source.listPost], cc: [] };
  }
  const mine = new Set([me.toLowerCase()]);
  const fromMe = source.from !== null && mine.has(lower(source.from));
  const primary = fromMe
    ? source.to
    : source.replyTo.length > 0
      ? source.replyTo
      : source.from
        ? [source.from]
        : [];
  // Your own message: its recipients, you left out — unless it went to you
  // alone (a note to yourself), which a follow-up answers to you again.
  const others = uniqueExcept(primary, fromMe ? mine : new Set());
  const to = others.length > 0 ? others : uniqueExcept(primary, new Set());
  const cc =
    kind === "reply-all"
      ? uniqueExcept(
          fromMe ? source.cc : [...source.to, ...source.cc],
          new Set([...mine, ...to.map(lower)]),
        )
      : [];
  return { to, cc };
}

/**
 * The kinds an answer to `source` can take, in the order the reply box offers
 * them: Reply; Reply to list when it came through a list that Reply does not
 * already write to; Reply all when it reaches someone Reply does not; Forward.
 */
export function answerKinds(source: AnswerSource, me: string): AnswerKind[] {
  const reply = answerRecipients("reply", source, me);
  const list =
    source.listPost !== null &&
    !reply.to.some((p) => lower(p) === lower(source.listPost!));
  const all = answerRecipients("reply-all", source, me).cc.length > 0;
  return [
    "reply",
    ...(list ? (["reply-list"] as const) : []),
    ...(all ? (["reply-all"] as const) : []),
    "forward",
  ];
}

/**
 * How an answer to `source` starts, written from `me`: its recipients
 * (`answerRecipients`), its subject (`Re:` / `Fwd:`), the quote under the
 * body — a reply's "On … wrote:", a forward's forwarded message with its
 * header — its files (a forward's, not the inline images, attached by
 * reference) and its threading: In-Reply-To the source's Message-ID,
 * References its References plus it. The body starts empty: what the
 * person writes is theirs alone, so the kind switches without touching it.
 */
export function startFrom(
  kind: AnswerKind,
  source: MessageContent,
  me: string,
  /** The thread `source` is in (what a forwarded file is fetched through). */
  threadId: string,
  fmt: DateFormatter,
): DraftStartContent {
  const own = messageIdsIn(source.rfc822MessageId)[0] ?? null;
  const references = [
    ...new Set([
      ...source.references.flatMap(messageIdsIn),
      ...(own === null ? [] : [own]),
    ]),
  ];
  const threading = { inReplyTo: own, references };
  const { to, cc } = answerRecipients(kind, source, me);
  if (kind === "forward") {
    const header = [
      "---------- Forwarded message ---------",
      `From: ${source.from ? formatAddressList([source.from]) : ""}`,
      `Date: ${longDate(source.date, fmt)}`,
      `Subject: ${source.subject}`,
      `To: ${formatAddressList(source.to)}`,
      ...(source.cc.length ? [`Cc: ${formatAddressList(source.cc)}`] : []),
    ].join("\n");
    return {
      to: "",
      cc: "",
      subject: prefixedSubject("forward", source.subject),
      body: "",
      quote: forwardDocument(header, contentForest(source)),
      ...threading,
      attachments: forwardedFiles(source, threadId),
      replyingTo: null,
    };
  }
  return {
    to: formatAddressList(to),
    cc: formatAddressList(cc),
    subject: prefixedSubject("reply", source.subject),
    body: "",
    quote: quoteOf(source, fmt),
    ...threading,
    attachments: [],
    replyingTo: {
      name:
        to.length === 0
          ? displayName(source.from)
          : to.map(displayName).join(", "),
      date: source.date.toISOString(),
    },
  };
}

/** A forward's files: the source's attachments (not its inline images), attached by reference. */
export function forwardedFiles(
  source: Pick<MessageContent, "id" | "attachments">,
  threadId: string,
): DraftAttachment[] {
  return source.attachments
    .filter((a) => !a.inline)
    .map((a) => ({
      kind: "forwarded" as const,
      threadId,
      messageId: source.id as string,
      partId: a.ref.partId,
      filename: a.filename,
      mimeType: a.mimeType,
      size: a.size,
    }));
}

/** A send-as identity's signature as plain text (null: none, or nothing left once the tags are out). */
export function signatureText(
  signature: SendIdentity["signature"],
): string | null {
  if (signature === null) return null;
  const text = (
    "text" in signature
      ? signature.text.replace(/\r\n?/g, "\n")
      : htmlToPlainText(signature.html)
  ).trim();
  return text === "" ? null : text;
}
