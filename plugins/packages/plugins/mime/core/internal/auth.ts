/**
 * Who signed a message (DKIM), from its header fields — pure, so every
 * reader of a message (a provider's parsed headers, a parsed .eml) reads one
 * answer.
 */

/** One header field as it stands in the message: name, value (unfolded). */
export type HeaderField = { name: string; value: string };

/** The domain an `@domain` / `local@domain` / bare `domain` value names, lower-cased. */
function domainOf(v: string): string | null {
  const d = v
    .slice(v.lastIndexOf("@") + 1)
    .trim()
    .replace(/^["']|["';,]+$/g, "")
    .toLowerCase();
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d) ? d : null;
}

/** An `Authentication-Results` value without its comments (`(…)`, nested too). */
function stripComments(v: string): string {
  let out = "";
  let depth = 0;
  for (const c of v) {
    if (c === "(") depth++;
    else if (c === ")" && depth > 0) depth--;
    else if (depth === 0) out += c;
  }
  return out;
}

/**
 * The domains whose DKIM signature the receiving server verified, in its
 * order: the `dkim=pass` results of the TOPMOST `Authentication-Results`
 * (the last hop's, the account's own server — one further down was written
 * by an earlier hop, the sender's side, and proves nothing), each its
 * `header.d`, else its `header.i`'s domain.
 */
function verifiedDomains(results: string): string[] {
  const out: string[] = [];
  // `authserv-id; resinfo; resinfo …` — the first is the server's id.
  for (const info of stripComments(results).split(";").slice(1)) {
    const words = info.trim().split(/\s+/);
    if (!/^dkim=pass$/i.test(words[0] ?? "")) continue;
    const prop = (name: string) =>
      words
        .find((w) => w.toLowerCase().startsWith(`${name}=`))
        ?.slice(name.length + 1);
    const d = prop("header.d") ?? prop("header.i");
    const domain = d === undefined ? null : domainOf(d);
    if (domain !== null && !out.includes(domain)) out.push(domain);
  }
  return out;
}

/**
 * The domains that signed a message (DKIM), first as listed — what a mail
 * reader's "via <domain>" is read from. When the receiving server recorded
 * its check (the topmost `Authentication-Results` names a `dkim` result),
 * only the signatures it verified (`dkim=pass`); a message no server
 * checked (a saved .eml, a local delivery), its `DKIM-Signature`s' own
 * `d=`, unverified. Empty: nobody signed it, or no signature verified.
 */
export function signingDomains(fields: readonly HeaderField[]): string[] {
  const results = fields.find(
    (f) => f.name.toLowerCase() === "authentication-results",
  );
  if (
    results !== undefined &&
    /(^|;)\s*dkim=/i.test(stripComments(results.value))
  ) {
    return verifiedDomains(results.value);
  }
  const out: string[] = [];
  for (const f of fields) {
    if (f.name.toLowerCase() !== "dkim-signature") continue;
    const d = /(?:^|;)\s*d\s*=\s*([^;\s]+)/i.exec(f.value)?.[1];
    const domain = d === undefined ? null : domainOf(d);
    if (domain !== null && !out.includes(domain)) out.push(domain);
  }
  return out;
}
