/**
 * A person's face while no picture is known — initials on a colour — and the
 * words of their name it is read from: pure, shared by every place Mail draws
 * a person (the thread list, the reader, compose's recipient chips) and the
 * shell's names.
 */

/** The avatar palette: six data colours, picked per sender (the prototype's `--k1…6`). */
const AVATAR_COLORS = [
  "#d4854f",
  "#8069c6",
  "#3797a6",
  "#6b7a94",
  "#cc9c42",
  "#3f6fd0",
] as const;

/** A person's colour: stable for one name (or address). */
export function avatarColor(key: string): string {
  let sum = 0;
  for (const ch of key) sum += ch.codePointAt(0) ?? 0;
  return AVATAR_COLORS[sum % AVATAR_COLORS.length]!;
}

/** Up to two initials of a name ("Maya Chen" → "MC"), else the address's first letter. */
export function initials(name: string | null, address: string): string {
  const words = nameWords(name);
  if (words.length === 0) return (address[0] ?? "?").toUpperCase();
  return words
    .slice(0, 2)
    .map((w) => w.match(LETTER)![0].toUpperCase())
    .join("");
}

/** A letter or a digit, in any script. */
const LETTER = /[\p{L}\p{N}]/u;

/**
 * A display name's words that say something: a word with no letter or digit
 * (an emoji a sender decorates its name with — "🔗 HyperTextes" — or a lone
 * dash) is left out, so a row never names a person by a glyph.
 */
export function nameWords(name: string | null): string[] {
  return (name ?? "")
    .trim()
    .split(/\s+/)
    .filter((w) => LETTER.test(w));
}
