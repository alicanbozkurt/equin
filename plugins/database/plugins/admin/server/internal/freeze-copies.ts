// Rewrites a plain-format restore script (`pg_restore -f`) so every table's
// rows load FROZEN: each `COPY <table> (<cols>) FROM stdin;` becomes
// `COPY … FROM stdin WITH (FREEZE);`, every other byte passes through as is.
//
// Why a fork loads frozen (see ./fork.ts): a plain COPY writes rows whose
// commit status is not yet on the page. The first pass over them afterwards —
// the fork's insert-triggered autovacuum, or any reader — sets those hint bits,
// and with data checksums on, each page's first hint after a checkpoint is
// WAL-logged as a full-page image. So a fork used to write its heap to WAL a
// second time, minutes after the restore. COPY FREEZE writes the rows frozen
// and the pages all-visible in the same WAL the load already writes, which
// leaves the first vacuum nothing to do. Postgres allows it only into a table
// created (or truncated) in the same transaction, so the script must run in
// ONE transaction that also creates the tables (`psql --single-transaction`
// over the pre-data and data sections).
//
// Pure byte transform, fed in chunks, so a dump of any size streams through
// it. The grammar is the text-format COPY pg_restore emits: a data block runs
// from its `COPY … FROM stdin;` line to a line that is exactly `\.`. Inside a
// block a row can never be exactly `\.` (a backslash in data is written `\\`),
// and a row is never mistaken for a statement because rows are skipped whole.
// Unchanged runs are passed through as slices found with indexOf, never line by
// line: a per-line pass over the ~300 MB script took 14 s of a fork.

const NL = 0x0a;
const COPY_PREFIX = Buffer.from("COPY ");
const NL_COPY_PREFIX = Buffer.from("\nCOPY ");
const FROM_STDIN = Buffer.from(" FROM stdin;");
const FROM_STDIN_FROZEN = Buffer.from(" FROM stdin WITH (FREEZE);");
const END_OF_DATA = Buffer.from("\\.\n");
const NL_END_OF_DATA = Buffer.from("\n\\.\n");

/** A restore script this rewriter does not recognise; the fork fails on it. */
export class FreezeCopiesError extends Error {}

export class FreezeCopies {
  #inData = false;
  /** The unfinished line the last chunk ended in, held back. */
  #carry: Buffer = Buffer.alloc(0);
  /**
   * Whether the next chunk starts a line. False only inside a data block whose
   * unfinished row was passed through rather than carried (see push).
   */
  #atLineStart = true;
  /** How many COPY statements were rewritten so far. */
  copies = 0;

  /**
   * Feed the next chunk; returns the bytes ready to write. Unchanged runs come
   * back as slices of the input, so a chunk costs a few searches, not a pass
   * per line.
   */
  push(chunk: Uint8Array): Buffer[] {
    const buf =
      this.#carry.length === 0
        ? Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)
        : Buffer.concat([this.#carry, chunk]);
    const startsLine = this.#atLineStart;
    const out: Buffer[] = [];
    // `pos` is at the start of a line (unless 0 and !startsLine);
    // [emitted, pos) is unchanged.
    let pos = 0;
    let emitted = 0;
    for (;;) {
      if (this.#inData) {
        const end =
          (pos > 0 || startsLine) && startsWithAt(buf, END_OF_DATA, pos)
            ? pos
            : nextAt(buf, NL_END_OF_DATA, pos);
        if (end === -1) break;
        this.#inData = false;
        pos = end + END_OF_DATA.length;
        continue;
      }
      const copy = startsWithAt(buf, COPY_PREFIX, pos)
        ? pos
        : nextAt(buf, NL_COPY_PREFIX, pos);
      if (copy === -1) break;
      const nl = buf.indexOf(NL, copy);
      if (nl === -1) {
        pos = copy;
        break;
      }
      const line = buf.subarray(copy, nl);
      if (!endsWith(line, FROM_STDIN)) {
        throw new FreezeCopiesError(
          `unrecognised COPY statement in the restore script: ${line.subarray(0, 200).toString()}`,
        );
      }
      out.push(
        buf.subarray(emitted, copy),
        line.subarray(0, line.length - FROM_STDIN.length),
        FROM_STDIN_FROZEN,
      );
      emitted = nl;
      pos = nl + 1;
      this.#inData = true;
      this.copies++;
    }
    // Hold back the unfinished last line: a marker may straddle the chunks.
    // Inside a data block, a partial row that is not at a line start here, or
    // is longer than `\.`, cannot be the end line, so it is passed through
    // rather than carried: carrying it would re-copy a huge row (a 100 MB
    // value) once per chunk.
    const lastNl = buf.lastIndexOf(NL);
    let keep = Math.max(pos, lastNl + 1);
    this.#atLineStart = true;
    if (
      this.#inData &&
      ((keep === 0 && !startsLine) ||
        buf.length - keep > END_OF_DATA.length - 1)
    ) {
      keep = buf.length;
      this.#atLineStart = false;
    }
    if (keep > emitted) out.push(buf.subarray(emitted, keep));
    // The carry is a copy; the returned slices are views of the chunk.
    this.#carry = Buffer.from(buf.subarray(keep));
    return out;
  }

  /** The script ended: returns its unterminated last line, if any. */
  end(): Buffer[] {
    const rest = this.#carry;
    this.#carry = Buffer.alloc(0);
    // A last line with no newline cannot be a COPY (its rows would follow).
    if (!this.#inData && startsWithAt(rest, COPY_PREFIX, 0)) {
      throw new FreezeCopiesError(
        `restore script ends in a COPY statement with no rows: ${rest.subarray(0, 200).toString()}`,
      );
    }
    if (this.#inData && !rest.equals(END_OF_DATA.subarray(0, 2))) {
      throw new FreezeCopiesError(
        "restore script ended inside a COPY data block (no `\\.` line): truncated dump",
      );
    }
    this.#inData = false;
    return rest.length > 0 ? [rest] : [];
  }
}

/** Index of the line that `marker` (`\n` + line start) begins, or -1. */
function nextAt(buf: Buffer, marker: Buffer, from: number): number {
  const i = buf.indexOf(marker, from === 0 ? 0 : from - 1);
  return i === -1 ? -1 : i + 1;
}

function startsWithAt(buf: Buffer, prefix: Buffer, at: number): boolean {
  return (
    buf.length - at >= prefix.length &&
    buf.subarray(at, at + prefix.length).equals(prefix)
  );
}

function endsWith(line: Buffer, suffix: Buffer): boolean {
  return (
    line.length >= suffix.length &&
    line.subarray(line.length - suffix.length).equals(suffix)
  );
}
