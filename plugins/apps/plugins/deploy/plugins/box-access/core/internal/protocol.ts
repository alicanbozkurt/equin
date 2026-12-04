import { INSPECT_EXIT_TRAILER } from "./constants";

/**
 * What one inspect session sends as its remote command:
 * `v1 <conversation-id> <base64 of the command's UTF-8>`.
 *
 * The forced command never hands the string to a shell to parse: it reads
 * `$SSH_ORIGINAL_COMMAND`, so no quoting of the user's command can break out,
 * and the conversation id lands in the audit entry. `-` when the caller is no
 * agent session. A raw `ssh` with the key (no `v1`) still runs, logged as
 * unattributed.
 */
export function encodeInspectRequest(opts: {
  conversationId: string | undefined;
  command: string;
}): string {
  const conv = opts.conversationId ?? "-";
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(conv)) {
    throw new Error(
      `encodeInspectRequest: conversation id ${JSON.stringify(conv)} is not [A-Za-z0-9_-]{1,80}`,
    );
  }
  if (opts.command.trim() === "") {
    throw new Error("encodeInspectRequest: empty command");
  }
  return `v1 ${conv} ${base64OfUtf8(opts.command)}`;
}

function base64OfUtf8(text: string): string {
  let binary = "";
  for (const byte of new TextEncoder().encode(text)) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

/**
 * Splits `inspect-shell`'s stderr into what the command wrote and its exit
 * code (the trailer line). `null` exit: no trailer, so the forced command did
 * not run the command to the end (an older box, a refusal before it ran) and
 * the caller reports the session's own failure.
 */
export function splitInspectStderr(stderr: string): {
  stderr: string;
  exitCode: number | null;
} {
  const lines = stderr.split("\n");
  // The trailer is the last non-empty line.
  let i = lines.length - 1;
  while (i >= 0 && lines[i] === "") i--;
  const last = i >= 0 ? lines[i]! : "";
  if (!last.startsWith(INSPECT_EXIT_TRAILER)) return { stderr, exitCode: null };
  const code = Number(last.slice(INSPECT_EXIT_TRAILER.length));
  if (!Number.isInteger(code)) return { stderr, exitCode: null };
  // inspect-shell writes a newline before the trailer, so drop it too.
  let end = i;
  if (end > 0 && lines[end - 1] === "") end--;
  return { stderr: lines.slice(0, end).join("\n"), exitCode: code };
}
