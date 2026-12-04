import {
  encodeImageKey,
  TranscriptLines,
} from "@plugins/conversations/plugins/transcript-source/server";
import type {
  JsonlEvent,
  TranscriptImage,
} from "@plugins/conversations/plugins/transcript-source/core";
import {
  IMAGE_SIZE_PREFIX_BYTES,
  readImageSize,
} from "@plugins/packages/plugins/image-size/core";

// The session files on disk, through the transcript parser
// (`transcript-source`): this host's reads of a chain and of the images its
// prompts reference.

/** One chain file as it was when last read: which file (its inode), how big, and when last written. */
interface ReadFile {
  path: string;
  dev: number;
  ino: number;
  size: number;
  mtimeMs: number;
}

/**
 * A chain read so far — what an incremental read continues from. `lines` holds
 * every complete line of `files`, in chain order.
 */
export interface ChainRead {
  lines: TranscriptLines;
  files: ReadFile[];
}

type ChainStatEntry = ReadFile;

async function statChainFiles(
  paths: readonly string[],
): Promise<ChainStatEntry[]> {
  const out: ChainStatEntry[] = [];
  for (const path of paths) {
    try {
      const st = await Bun.file(path).stat();
      out.push({
        path,
        dev: st.dev,
        ino: st.ino,
        size: st.size,
        mtimeMs: st.mtimeMs,
      });
    } catch (err) {
      // A chain entry whose transcript has not landed on disk yet is skipped
      // (the status reconciler records the session id before Claude writes the
      // file); any other failure propagates.
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
  }
  return out;
}

/**
 * Whether `previous` can be continued into the chain as it is now: the same
 * files, in the same order, each still the same file (a rewind renames the old
 * one away and writes a new one), none shorter than what was read, and only the
 * LAST one grown — a line appended to an earlier file would land after lines of
 * later ones. New files may follow. Anything else is read again from scratch.
 * (An earlier file is compared by size, not by what was consumed of it: one
 * ending in a line its writer never finished stays continuable.)
 */
function continues(
  before: readonly ChainStatEntry[],
  now: readonly ChainStatEntry[],
): boolean {
  if (now.length < before.length) return false;
  for (let i = 0; i < before.length; i++) {
    const was = before[i]!;
    const is = now[i]!;
    if (is.path !== was.path || is.ino !== was.ino || is.dev !== was.dev) {
      return false;
    }
    if (is.size < was.size) return false;
    if (i < before.length - 1 && is.size !== was.size) return false;
  }
  return true;
}

/**
 * Every chain read still alive, by its files: what a read of the same files
 * continues from, whoever made it.
 *
 * Why: opening a conversation reads its chain twice at once, from two callers
 * that know nothing of each other: the transcript watch's first read of its
 * room, and the `jsonl-events` memo's compute behind every pane. Each was a
 * full parse of the same files (main, 2026-12-04: a 12 MB transcript, both
 * ~0.9 s, their slices alternating on the one `transcript-turn` queue, so the
 * panes waited twice the parse). Held here, the second reader joins the
 * first's `TranscriptLines`, which already serialises catch-ups (bytes it has
 * consumed are never decoded again) and builds the events once per change.
 *
 * Weak: an entry lives exactly as long as someone holds its read (a watched
 * room holds its own, an in-flight read its own) — a chain nobody watches is
 * the collector's, never kept for the life of the process.
 */
const liveReads = new Map<string, WeakRef<ChainRead>>();
const forgetRead = new FinalizationRegistry<string>((key) => {
  if (liveReads.get(key)?.deref() === undefined) liveReads.delete(key);
});

/**
 * Whether `now` is an earlier stat of the files `newer` describes: the same
 * files, none bigger nor written later. A file cut short in place is written
 * later (a newer mtime), so it is never mistaken for one.
 */
function isOlderStat(
  now: readonly ChainStatEntry[],
  newer: readonly ChainStatEntry[],
): boolean {
  return (
    now.length === newer.length &&
    now.every((was, i) => {
      const is = newer[i]!;
      return (
        is.path === was.path &&
        is.ino === was.ino &&
        is.dev === was.dev &&
        was.size <= is.size &&
        was.mtimeMs <= is.mtimeMs
      );
    })
  );
}

function chainKey(paths: readonly string[]): string {
  return paths.join("\0");
}

/**
 * Read a session chain, continuing a read of the same files when they allow
 * it — the live one any reader of them holds, else `previous` — so an append
 * costs the bytes appended, not the chain, and two readers of one chain read
 * it once. With neither continuable it is a full read.
 */
export async function readChain(
  paths: readonly string[],
  previous?: ChainRead,
): Promise<ChainRead> {
  const now = await statChainFiles(paths);
  // From here to the registration nothing awaits: two readers of one chain
  // cannot both miss and each start a full read.
  const key = chainKey(paths);
  const live = liveReads.get(key)?.deref();
  let read: ChainRead;
  if (live && continues(live.files, now)) {
    read = live;
    // Recorded before the catch-up, so a reader joining this one mid-read
    // checks its files against what this one is reading (consumption itself
    // is tracked by the lines, per file).
    read.files = now;
  } else if (live && isOlderStat(now, live.files)) {
    // This stat finished after a newer one of the same files (a file is
    // stat'ed in turn, and an agent writing grows it between): the live read
    // is already past it. Join it, keeping its newer files.
    read = live;
  } else {
    read =
      previous && continues(previous.files, now)
        ? previous
        : { lines: new TranscriptLines(keyPromptImage), files: [] };
    read.files = now;
    liveReads.set(key, new WeakRef(read));
    forgetRead.register(read, key);
  }
  for (const file of now) {
    await read.lines.catchUp(file.path, file.size, (from, to) =>
      Bun.file(file.path).slice(from, to).bytes(),
    );
  }
  return read;
}

/**
 * Read every file of a session chain and merge them. A chain entry whose
 * transcript has not landed on disk yet is skipped; any other read failure
 * propagates. A copy: the held lines keep growing with the chain.
 */
export async function readChainLines(
  paths: string[],
): Promise<readonly Record<string, unknown>[]> {
  return [...(await readChain(paths)).lines.lines()];
}

export function readJsonlEvents(path: string): Promise<JsonlEvent[]> {
  return readJsonlEventsFromChain([path]);
}

export async function readJsonlEventsFromChain(
  paths: string[],
): Promise<JsonlEvent[]> {
  return (await readChain(paths)).lines.events();
}

/**
 * A prompt's referenced image (`@/path.png`) as a key the page loads it by —
 * the file's path and (mtime, size), so the key names these bytes and no later
 * ones — with its natural size read from the file's header; `null` when there
 * is no such file, which renders the reference as text.
 */
async function keyPromptImage(
  path: string,
): Promise<Omit<TranscriptImage, "mime"> | null> {
  try {
    const file = Bun.file(path);
    const st = await file.stat();
    if (!st.isFile()) return null;
    let read = readImageSize(
      await file.slice(0, IMAGE_SIZE_PREFIX_BYTES).bytes(),
    );
    if (read.kind === "truncated" && st.size > IMAGE_SIZE_PREFIX_BYTES) {
      read = readImageSize(await file.bytes());
    }
    return {
      key: encodeImageKey({
        kind: "path",
        path,
        mtimeMs: st.mtimeMs,
        size: st.size,
      }),
      ...(read.kind === "size" ? read.size : {}),
    };
  } catch (err) {
    if (!(err instanceof Error) || !("code" in err)) throw err;
    // File system error (ENOENT, EACCES, etc.) — treat as missing image; render as text
    return null;
  }
}
