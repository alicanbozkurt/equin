import type { ReactNode } from "react";

/** A subscriber's address, as a link that writes to them from the user's own mail client. */
export function EmailLink({ email }: { email: string }): ReactNode {
  return (
    <a
      href={`mailto:${email}`}
      className="underline decoration-border underline-offset-2 hover:decoration-current"
      // A mail link inside a row: writing must not also activate the row.
      onClick={(e) => e.stopPropagation()}
    >
      {email}
    </a>
  );
}
