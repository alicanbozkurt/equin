/**
 * BIMI (Brand Indicators for Message Identification), read: a sender domain
 * publishes its logo as a TXT record at `default._bimi.<domain>` —
 * `v=BIMI1; l=<https URL of an SVG Tiny PS logo>; a=<certificate>`. Pure.
 */

/** Where a domain's BIMI record lives. */
export function bimiRecordName(domain: string): string {
  return `default._bimi.${domain}`;
}

/** What a domain's TXT answers at its BIMI name say. */
export type BimiRecord = { kind: "logo"; url: string } | { kind: "none" };

/**
 * The logo a domain's TXT records name: the one `v=BIMI1` record's `l=` tag
 * (an https URL). No record, several (the spec ignores them all), a record
 * declining a logo (`l=` empty) or naming a non-https one: none.
 */
export function parseBimiRecords(records: readonly string[]): BimiRecord {
  const bimi = records
    .map(parseTags)
    .filter((tags) => tags.get("v")?.toUpperCase() === "BIMI1");
  if (bimi.length !== 1) return { kind: "none" };
  const l = bimi[0]!.get("l");
  if (l === undefined || l === "") return { kind: "none" };
  // `l=` may list several comma-separated URLs (an old draft); the first.
  const url = l.split(",")[0]!.trim();
  if (!url.toLowerCase().startsWith("https://")) return { kind: "none" };
  return { kind: "logo", url };
}

/** `v=BIMI1; l=https://…` → its tags, keys lowercased. */
function parseTags(record: string): Map<string, string> {
  const tags = new Map<string, string>();
  for (const part of record.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    tags.set(part.slice(0, eq).trim().toLowerCase(), part.slice(eq + 1).trim());
  }
  return tags;
}

/**
 * Whether an SVG logo is safe to store and serve from the app's origin: an
 * SVG Tiny PS logo (what BIMI requires) has no script, no event handler, no
 * foreign content and no external reference — so one that has any is
 * refused rather than cleaned. The attachment route serves it inline, so an
 * SVG with a script would run on this origin if opened directly.
 */
export function isSafeBimiSvg(svg: string): boolean {
  if (!/<svg[\s>]/i.test(svg)) return false;
  return !UNSAFE_SVG.some((re) => re.test(svg));
}

const UNSAFE_SVG = [
  /<script/i,
  /<foreignObject/i,
  /<iframe/i,
  /<object/i,
  /<embed/i,
  /\son[a-z]+\s*=/i,
  /javascript:/i,
  // Any href or src that is not a same-document fragment.
  /(?:href|src)\s*=\s*["'](?!#)/i,
  /@import/i,
  /url\(\s*["']?(?!#)/i,
];
