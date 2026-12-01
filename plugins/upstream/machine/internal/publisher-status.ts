import { db } from "@plugins/database/server";
import {
  gitTagsServed,
  lastKnownMainSha,
  lastKnownTagsDigest,
  refHeadServed,
} from "@plugins/infra/plugins/git/plugins/git-watcher/server";
import { createGitStateMemo } from "@plugins/infra/plugins/git/plugins/git-read-cache/server";
import { resolveUpstreamRemote } from "@plugins/infra/plugins/git/plugins/remotes/core";
import { getWorktreeRoot } from "@plugins/infra/plugins/spawn/core";
import {
  isMain,
  runtimeNamespace,
} from "@plugins/infra/plugins/runtime-identity/core";
import { MAIN_COMPOSITION_ID } from "@plugins/infra/plugins/namespace/core";
import { getServerCommit } from "@plugins/build/plugins/server-build-id/server";
import { _buildRuns } from "@plugins/build/plugins/run-ledger/server";
import {
  inflightRunOn,
  lastClosedRunOn,
} from "@plugins/build/plugins/run-ledger/machine";
import { serveValue } from "@plugins/network/plugins/live/machine";
import {
  readOwnReleases,
  releasesHolding,
  type OwnReleases,
} from "@plugins/upstream/core";
import {
  upstreamPublisherStatus,
  type PublisherStatus,
  type Releasability,
} from "@plugins/upstream/plugins/release/core";

/**
 * The publisher's releases (see `PublisherStatus`): served by main's backend
 * on the checkout that has no upstream because it IS the canonical repo;
 * `not-publisher` everywhere else (a clone, or any worktree's backend — a
 * release is cut from main's checkout only).
 *
 * External (git and the served dist are most of its truth), recomputed on
 * what can change it: `main` moving (the unreleased count), a tag created
 * or deleted (a cut, from the endpoint or `./equin version cut` in a
 * terminal: the latest release and the unreleased count), a write to
 * `build_runs` (a build starting or ending), and the backend serving a new
 * build (a restart reads it fresh; an adopted deploy notifies, machine barrel).
 * Nothing GitHub says reaches it: that is `upstream.publication`
 * (./publication.ts), which reads no git. Bundled here, every forwarder
 * connecting (three repos, on every main restart) and every run stored re-ran
 * this loader's git spawns for an unchanged value (report-1794960600-sz5i1r).
 */
export const publisherStatusServed = serveValue(upstreamPublisherStatus, {
  source: "external",
  changes: "notified",
  reads: {
    tables: [_buildRuns],
    reason:
      "a build starting or ending changes whether the served commit can be released",
  },
  recomputeOn: [refHeadServed, gitTagsServed],
  loader: () => readPublisherStatus(),
});

async function readPublisherStatus(): Promise<PublisherStatus> {
  if (!isMain()) return { kind: "not-publisher" };
  const root = await getWorktreeRoot();
  if (!(await isPublisher(root))) return { kind: "not-publisher" };
  const own = await ownReleases.get(root, ownReleasesSignature, () =>
    readOwnReleases(root),
  );
  return {
    kind: "publisher",
    latest: own.latest,
    unreleased: own.unreleased,
    releasable: await readReleasability(root),
  };
}

/*
 * The git half, read only when what it reads moved. Most recomputes are a
 * `build_runs` write (a build starting, a build ending) or an adopted deploy —
 * three or four per `main` advance — and none of them moves a ref; yet each
 * re-ran every git read (5 spawns, 1–2 s of a loaded host's spawn time,
 * report-1795585993-9rn1o6). So each git read is memoized on exactly the
 * facts it reads, held by git-watcher in memory (no subprocess): the newest
 * release and the unreleased count on `main`'s sha and the tag listing's
 * digest, the releases holding a commit on that commit and the digest. A
 * build_runs recompute then runs no git at all, an adopted deploy one
 * `for-each-ref --contains`, a `main` advance two. While the watcher does not
 * know a fact (not seeded, a failed read), the signature never matches: git
 * is read.
 */
const ownReleases = createGitStateMemo<OwnReleases>({
  name: "upstream.own-releases",
});
const releasesHoldingMemo = createGitStateMemo<string[]>({
  name: "upstream.releases-holding",
});

/** A signature from the watcher's facts, or one no entry carries while one is unknown. */
function watchedSignature(...facts: (string | null)[]): string {
  if (facts.some((f) => f === null)) return `unknown:${crypto.randomUUID()}`;
  return facts.join("|");
}

async function ownReleasesSignature(): Promise<string> {
  return watchedSignature(lastKnownMainSha(), lastKnownTagsDigest());
}

/*
 * Whether this checkout publishes: its remotes, read once per process (the
 * publish target it rests on is memoized per process already —
 * infra/git/remotes resolvePublishTarget). Re-read after a failure, which is
 * thrown to the caller that hit it.
 */
const publisherOf = new Map<string, Promise<boolean>>();

function isPublisher(root: string): Promise<boolean> {
  const held = publisherOf.get(root);
  if (held !== undefined) return held;
  const read = (async () => {
    try {
      const upstream = await resolveUpstreamRemote(root);
      return upstream.kind === "none" && upstream.reason === "is-publisher";
    } catch (err) {
      publisherOf.delete(root);
      throw err;
    }
  })();
  publisherOf.set(root, read);
  return read;
}

/** The cut's own checks (`./equin version cut`), against main's served build. */
async function readReleasability(root: string): Promise<Releasability> {
  const namespace = runtimeNamespace();
  const target = { only: MAIN_COMPOSITION_ID };
  const inflight = await inflightRunOn(db, namespace, target);
  if (inflight.kind === "run")
    return { kind: "building", commit: inflight.commitHash };
  const commit = await getServerCommit();
  if (commit === null) return { kind: "not-served" };
  const build = await lastClosedRunOn(db, namespace, target, commit);
  if (build.kind !== "run") return { kind: "no-build", commit };
  if (build.exitCode !== 0) return { kind: "failed", commit, runId: build.id };
  const [tag] = await releasesHoldingMemo.get(
    root,
    async () => watchedSignature(commit, lastKnownTagsDigest()),
    () => releasesHolding(root, commit),
  );
  if (tag !== undefined) return { kind: "released", commit, tag };
  return { kind: "ready", commit };
}
