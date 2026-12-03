import type { MessageId } from "@plugins/apps/plugins/mail/plugins/provider/core";

/**
 * Where Gmail lists a message: its receipt time, which Gmail's message id
 * carries in its bits above the low 20 (`id >> 20` is milliseconds since the
 * epoch). `messages.list` orders by it and `before:` cuts on it, but neither
 * the list nor a summary answers it (`internalDate`, the summary's `date`,
 * is the time the message says it was sent).
 *
 * Measured on main's cache (2026-12-03, 2,631 messages): the id's time equals
 * `internalDate` to the second for mail delivered at once, runs ahead of it
 * by more than 10 min for 57 (a list server's late delivery: "KDE Plasma 6.8
 * Beta 2", dated Sep 24 13:20, id time Sep 25 01:21, listed by Gmail above
 * the Sep 24 13:26–19:08 mail), up to 14 h, and behind it by at most 1 m 53 s.
 */
export function gmailListedAt(m: { id: MessageId; date: Date }): Date {
  const id = m.id as string;
  if (!/^[0-9a-f]{1,16}$/.test(id)) {
    throw new Error(
      `[mail/gmail] message id ${JSON.stringify(id)} is not Gmail's 64-bit hex id: its receipt time cannot be read`,
    );
  }
  return new Date(Number(BigInt(`0x${id}`) >> 20n));
}
