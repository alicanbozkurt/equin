/**
 * A sentence end: `.`, `!` or `?`, then whitespace, then a capital — so a
 * path (`./equin`), a file (`x.test.ts`) or a version (`v1.2`) never ends
 * one. The word before it must not be a common abbreviation.
 */
const SENTENCE_END = /[.!?]\s+(?=[A-Z])/g;
const ABBREVIATION = /(?:^|[\s(])(?:e\.g|i\.e|etc|vs|cf)\.$/i;

/**
 * A commit subject cut into its headline — the first sentence — and the rest.
 * This repo's subjects often carry the whole message on one line ("what.
 * Asked by the user: … Cause: … Fix: …"); the pane heads with the first
 * sentence and folds the rest into the body. `rest` is "" when the subject is
 * one sentence.
 */
export function splitHeadline(subject: string): {
  headline: string;
  rest: string;
} {
  for (const m of subject.matchAll(SENTENCE_END)) {
    const end = m.index + 1;
    if (ABBREVIATION.test(subject.slice(0, end))) continue;
    return {
      headline: subject.slice(0, end),
      rest: subject.slice(m.index + m[0].length),
    };
  }
  return { headline: subject, rest: "" };
}
